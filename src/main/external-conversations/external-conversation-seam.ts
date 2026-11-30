import type {
  ConnectorAsker,
  ConnectorAnswer
} from '../../shared/connectors/connector-cloud-contract'
import { CHAT_GONE_REFUSAL } from '../../shared/connectors/connector-cloud-contract'
import type { AdmittedMessage } from '../native-chat/agent-session-wire/host/structured-agent-session-host-types'
import { nameLinkedPlace } from './external-conversation-place'
import { isBotAgent } from '../../shared/bot-types'
import {
  type ConversationChatHost,
  chatTurnFacts,
  watchChatNews
} from './external-conversation-chat'
import { answerConversation } from './external-conversation-answer'
import { chatPromptFacts } from './external-conversation-chat-prompts'
import { botChatFor, linkedBotChat } from './external-conversation-bots'
import {
  ChatDeliveries,
  linkedChat,
  type LinkableChat
} from './external-conversation-chat-delivery'
import { cancelConversation } from './external-conversation-cancel'
import { resumeRefusal } from './external-conversation-resume'
import { ConversationChain, refusalOf, type QueuedWork } from './external-conversation-chain'
import { GoneChats } from './external-conversation-gone-chats'
import { ConversationEvents, type ConversationWatchListener } from './external-conversation-events'
import { conversationOwnsTurn } from './external-conversation-chat-turns'
import { conversationWorkerActivities } from './external-conversation-workers'
import { chatPromptReads } from './external-conversation-prompt-standing'
import type { DeliveryReceipts } from './external-conversation-delivery-receipts'
import {
  HOST_CLOCK,
  type ExternalConversationHost,
  type ExternalConversationSeamDeps
} from './external-conversation-host'
import {
  findLink,
  findLinkForSession,
  findConversationChat,
  type LinkedConversation
} from './external-conversation-links'
import { writeChatLink } from './external-conversation-link-writes'
import {
  conversationId,
  type ConnectorMessage,
  type ConnectorStartInput,
  refused,
  type ConversationKey,
  type ConversationStart,
  type Delivery
} from './external-conversation-types'

import { fetchAskerImages, type ConnectorImage } from './connector-asker-images'
import { reservedCarriedImages } from './connector-carried-images'
import type { PreparedConnectorCarry } from './external-conversation-chat-send'
import { readCarriedMessages } from './external-conversation-returned-carry'
import { recordAdmittedTurn, recordLastTurn } from './external-conversation-last-turn'
export type { ExternalConversationSeamDeps } from './external-conversation-host'

type ImageDestination = Parameters<typeof fetchAskerImages>[1] & { sessionId?: string }
type PreparedImages = { images: readonly ConnectorImage[]; carry?: PreparedConnectorCarry }

/** One enabled period: disabling settles queued work and aborts running work at its next boundary. */
export class ExternalConversationSeam {
  private readonly abort = new AbortController()
  readonly signal = this.abort.signal
  private readonly chain = new ConversationChain(this.abort.signal)
  /** Runs `work` in the conversation's queue after its deliveries; a Stop settles it or aborts it. */
  readonly queued = (key: ConversationKey, work?: QueuedWork): Promise<Delivery> =>
    this.chain.after(conversationId(key), work)
  private readonly linked = new Map<string, { key: ConversationKey; worktreeId: string }>()
  private readonly chatDeliveries = new ChatDeliveries((...link) => this.linkChat(...link))
  /** Built by the first watcher, so an unwatched seam subscribes to nothing. */
  private events: ConversationEvents | null = null
  private readonly releaseRemovals: () => void
  /** Links whose chat was deleted: dropped, and the cloud told the thread is free. */
  readonly goneChats: GoneChats

  constructor(private readonly deps: ExternalConversationSeamDeps) {
    this.goneChats = new GoneChats({ ...deps, released: (dropped) => this.unlinked(dropped) })
    // Cancel removed-workspace lanes; surviving links distinguish same-path twins on other hosts.
    this.releaseRemovals = deps.onWorkspaceRemoved((worktreeId) => {
      for (const [id, { key, worktreeId: linkedTo }] of this.linked) {
        if (linkedTo === worktreeId && !findLink(this.deps.store, key)) {
          this.linked.delete(id)
          this.chain.cancel(id, 'agent_not_reachable')
        }
      }
    })
  }

  dispose(reason: 'connectors_disabled'): void {
    this.releaseRemovals()
    this.resetAccount()
    this.chatDeliveries.stopFollowing()
    this.abort.abort(reason)
  }

  /** Signed out or switched account: drop what the last account's cloud was shown; keep working. */
  resetAccount(): void {
    this.events?.reset()
    this.chatDeliveries.clear()
  }

  answer(
    host: ExternalConversationHost,
    key: ConversationKey,
    promptId: string,
    answer: string | ConnectorAnswer
  ): Promise<Delivery> {
    return answerConversation(host, { ...this.deps, events: this.events }, key, {
      promptId,
      ...(typeof answer === 'string' ? { optionId: answer } : answer),
      signal: this.abort.signal
    })
  }

  /** Receipted like a send, so a retried delivery never cancels twice. */
  cancel(
    host: ExternalConversationHost,
    key: ConversationKey,
    id: string,
    turnId?: number
  ): Promise<Delivery> {
    const seam = { ...this.deps, chain: this.chain }
    const args = turnId === undefined ? [] : [turnId]
    // A Stop bound to a turn never lands on a later one.
    const turnIsCurrent = () =>
      turnId === undefined ||
      this.replyTarget(findLink(this.deps.store, key)?.link.paneKey ?? '')?.turnId === turnId
    return this.deps.receipts.run(key, id, 'connector.cancel', args, async () =>
      turnIsCurrent()
        ? cancelConversation(host, seam, key, this.abort.signal, turnIsCurrent)
        : refused('turn_not_running')
    )
  }

  /** Whether a chat's current or next turn is a connector's delivery, not its owner's. */
  deliveredTurn(sessionId: string): boolean {
    return this.chatDeliveries.pending(sessionId)
  }

  /** Whether the chat's running turn is its conversation's, so workers it starts report there too: a
   *  turn the owner typed that the Slack mirror posted to the thread is the thread's ask as well. */
  conversationTurn(chats: ConversationChatHost | undefined, sessionId: string): boolean {
    const linked = findLinkForSession(this.deps.store, sessionId)
    return Boolean(
      linked &&
      (conversationOwnsTurn(linked.link, this.turnFacts(chats)) ||
        this.deps.slackMirror?.()?.turnPosted(sessionId))
    )
  }

  private turnFacts(chats: ConversationChatHost | undefined) {
    return chatTurnFacts(chats, this.deps.store, (id) => this.chatDeliveries.pending(id))
  }

  /** Null unless a watch runs (replies need the connector) and the chat is linked. */
  replyTarget(paneKey: string): ReturnType<ConversationEvents['replyTarget']> {
    return this.events?.replyTarget(paneKey) ?? null
  }

  /** A snapshot of every linked conversation first, then its events; returns the release. */
  watch(host: ExternalConversationHost, listener: ConversationWatchListener): () => void {
    if (this.abort.signal.aborted) {
      throw new Error('connectors_disabled')
    }
    this.events ??= new ConversationEvents({
      store: this.deps.store,
      readHookRow: this.deps.readHookRow,
      onAgentPaneChange: this.deps.onAgentPaneChange,
      ...chatPromptReads(host.chat),
      onChatNews: (listener) => (host.chat ? watchChatNews(host.chat, listener) : () => {}),
      onWatchDisposed: () => this.chatDeliveries.followUnwatched(host.chat),
      chatTurnOrigin: (sessionId, turnAt) => this.chatDeliveries.origin(sessionId, turnAt),
      ...(this.deps.actsForOf ? { actsForOf: this.deps.actsForOf } : {}),
      chatTurnDelivered: this.turnFacts(host.chat).delivered,
      runningTurnReported: this.turnFacts(host.chat).reported,
      chatTurnDelivery: (sessionId, turnAt) => this.chatDeliveries.started(sessionId, turnAt),
      chatTurnWaiting: (sessionId) => this.chatDeliveries.waiting(sessionId),
      workLinks: async (link) => (await host.bots?.workLinks(link)) ?? [],
      workerActivities: (links) => conversationWorkerActivities(host, links),
      promptsAudience: () => this.deps.promptsAudience?.() === true,
      mirrorTurn: (sessionId) => this.deps.slackMirror?.()?.turnEnded(sessionId) ?? null,
      replyFill: () => this.deps.replyFill?.() ?? null,
      ...chatPromptFacts(host.chat),
      ...HOST_CLOCK
    })
    this.chatDeliveries.stopFollowing()
    const release = this.events.watch(listener)
    this.deps.watched?.()
    return release
  }

  /** A turn end held for the owner's Slack posts, told now; false while nothing watches. */
  tellTurnEnd(event: Parameters<ConversationEvents['tell']>[0]): boolean {
    return this.events?.tell(event) ?? false
  }

  /** A bot's conversation is a native chat, which starts whether or not status hooks are on. */
  async start(
    host: ExternalConversationHost,
    key: ConversationKey,
    deliveryId: string,
    input: ConnectorStartInput
  ): Promise<ConversationStart> {
    const { agent, target, prompt, ...message } = input
    const request = { ...message, text: prompt, deliveryId }
    const initial = await this.runRequest(
      host,
      key,
      deliveryId,
      'connector.start',
      [agent, target, prompt],
      request,
      () => (isBotAgent(agent) ? this.imageDestination(host, key, target) : undefined),
      async (signal, prepared) => {
        if (!isBotAgent(agent)) {
          return refused('unsupported_agent')
        }
        const chat = await botChatFor(this.deps.store, host.bots, key, target)
        return 'outcome' in chat
          ? chat
          : this.deliverToChat(host, key, chat, request, signal, prepared)
      }
    )
    return { conversation: key, initial }
  }

  send(
    host: ExternalConversationHost,
    key: ConversationKey,
    deliveryId: string,
    message: ConnectorMessage
  ): Promise<Delivery> {
    const id = conversationId(key)
    const queued = findLink(this.deps.store, key)
    if (queued) {
      this.linked.set(id, { key, worktreeId: queued.workspace.worktreeId })
    }
    let preparingLink: LinkedConversation | null = null
    return this.runRequest(
      host,
      key,
      deliveryId,
      'connector.send',
      [message.text],
      message,
      () => {
        preparingLink = findLink(this.deps.store, key)
        return this.imageDestination(host, key, preparingLink?.link.bot)
      },
      async (signal, prepared) => {
        const linked = findLink(this.deps.store, key)
        if (!linked) {
          if (preparingLink) {
            return this.goneChats.settle(key, refused(CHAT_GONE_REFUSAL))
          }
          throw new Error('external_conversation_not_found')
        }
        const delivered = await this.deliver(
          host,
          key,
          linked,
          { ...message, deliveryId },
          signal,
          prepared
        )
        return this.goneChats.settle(key, delivered)
      }
    )
  }

  private runRequest(
    host: ExternalConversationHost,
    key: ConversationKey,
    deliveryId: string,
    method: 'connector.start' | 'connector.send',
    payload: unknown,
    message: ConnectorMessage,
    destination: () => ImageDestination | undefined,
    deliver: (signal: AbortSignal, prepared?: PreparedImages) => Promise<Delivery>
  ): Promise<Delivery> {
    const { receipts, askerImages } = this.deps
    const id = conversationId(key)
    const preparation = message.imagePreparation
    if (!preparation || !askerImages || receipts.known(key, deliveryId)) {
      return receipts.run(key, deliveryId, method, payload, () => this.chain.enqueue(id, deliver))
    }

    // Hold the conversation's sequence, but don't create a durable receipt or a chat while a
    // download is still preparing. After a quit during that work the cloud may send it again.
    return this.chain.enqueue(id, async (lane) => {
      const signal = AbortSignal.any([lane, preparation.signal])
      if (signal.aborted) {
        return refused(refusalOf(signal))
      }
      if (!receipts.admits(key, deliveryId, method)) {
        return refused('delivery_backlog_full')
      }
      const target = receipts.known(key, deliveryId) ? undefined : destination()
      let carry: PreparedConnectorCarry | undefined
      const images = target
        ? await fetchAskerImages(askerImages, target, key, message, signal, {
            preparation,
            earlierSpace: async (direct, bounded) => {
              const sessionId = target.sessionId
              const chat = sessionId ? await host.chat?.ensure() : null
              const messages =
                chat && sessionId
                  ? await readCarriedMessages(
                      chat,
                      { ...key, sessionId },
                      message.reply?.account,
                      direct.length
                    )
                  : null
              const space = await reservedCarriedImages(messages?.blocks ?? [], bounded)
              if (sessionId && messages && !bounded.aborted) {
                carry = { sessionId, messages, space }
              }
              return space
            }
          })
        : undefined
      if (signal.aborted || preparation.msLeft() <= 0) {
        return refused(signal.aborted ? refusalOf(signal) : 'conversation_cancelled')
      }
      const prepared = images ? { images, carry } : undefined
      return receipts.run(key, deliveryId, method, payload, () => deliver(signal, prepared))
    })
  }

  private imageDestination(
    host: ExternalConversationHost,
    key: ConversationKey,
    bot: LinkableChat['bot']
  ): ImageDestination | undefined {
    if (!bot || !host.bots || host.bots.refusal(bot.botId)) {
      return undefined
    }
    const linked = linkedBotChat(this.deps.store, key, bot)
    const agent = linked?.agent ?? host.bots.agent?.(bot.botId)
    return agent ? { agent, bot, sessionId: linked?.sessionId } : undefined
  }

  /** Its delivery receipts: what an earlier process's received delivery came to (never run again),
   *  and the receipts a batch's later sends settle through (connector-delivery-batches). */
  get receipts(): DeliveryReceipts {
    return this.deps.receipts
  }

  /** The chat a conversation is linked to on this host, if any. */
  linkedChat(key: ConversationKey, botId?: string) {
    return findConversationChat(this.deps.store, key, botId)
  }

  /**
   * Links an event's conversation to the chat its automation run already started, as a delivery would:
   * the turn's replies and final message go to the event's thread. False once connectors are off.
   */
  adoptRun(key: ConversationKey, chat: LinkableChat, text: string): boolean {
    if (this.abort.signal.aborted) {
      return false
    }
    try {
      this.chatDeliveries.adopt(key, chat, text)
    } catch (error) {
      console.warn('[connectors] could not link an automation run to its thread', error)
      return false
    }
    this.linked.set(conversationId(key), { key, worktreeId: chat.worktreeId })
    return true
  }

  /** Links a conversation to an existing native chat, which runs only on this host. */
  linkChat(key: ConversationKey, chat: LinkableChat, text?: string, asker?: ConnectorAsker): void {
    const fresh = findLink(this.deps.store, key) === null
    const written = writeChatLink(this.deps.store, key, chat, text)
    const linked = (asker && this.deps.slackMirror?.()?.opened(written, asker, fresh)) || written
    if (linked) {
      this.events?.linked(linked, this.deps.actsForOf?.(chat.sessionId))
      this.deps.onLinked?.()
    } else {
      const kept = findLink(this.deps.store, key)
      if (kept) {
        this.events?.delivered(kept.link)
      }
    }
    if (asker && chat.bot) {
      void nameLinkedPlace(this.deps, key, chat.bot.botId, asker.place, this.abort.signal)
    }
  }

  /** Which side began the chat's latest turn, as its host admitted the message. */
  messageAdmitted(message: AdmittedMessage): void {
    recordAdmittedTurn(this.deps, message)
  }

  private unlinked(dropped: LinkedConversation): void {
    this.linked.delete(conversationId(dropped.link))
    this.events?.unlinked(dropped)
    this.deps.onLinked?.()
  }

  private async deliverToChat(
    host: ExternalConversationHost,
    key: ConversationKey,
    chat: LinkableChat,
    message: ConnectorMessage & { deliveryId: string },
    signal: AbortSignal,
    prepared?: PreparedImages
  ): Promise<Delivery> {
    this.linked.set(conversationId(key), { key, worktreeId: chat.worktreeId })
    // A bot's request (and any carried follow-ups) may list images; they go with its words.
    const images =
      prepared?.images ??
      (await fetchAskerImages(this.deps.askerImages, chat, key, message, signal, {
        directOnly: true
      }))
    const delivered = await this.chatDeliveries.deliver(host.chat, key, chat, {
      ...message,
      signal,
      ...(images.length > 0 ? { images } : {}),
      ...(prepared?.carry ? { preparedCarry: prepared.carry } : {})
    })
    // Its outbox row may have committed even when the send was then rejected: watch from now on.
    if (message.reply) {
      this.deps.replyAdmitted?.(chat.sessionId)
    }
    // A new conversation's link is written only once its chat took the message, after admission.
    if (delivered.outcome !== 'refused') {
      recordLastTurn(this.deps, key, 'conversation', {
        worktreeId: chat.worktreeId,
        sshHostId: null
      })
    }
    return delivered
  }

  private async deliver(
    host: ExternalConversationHost,
    key: ConversationKey,
    { workspace, link }: LinkedConversation,
    message: ConnectorMessage & { deliveryId: string },
    signal: AbortSignal,
    prepared?: PreparedImages
  ): Promise<Delivery> {
    const chat = link.bot
      ? await botChatFor(this.deps.store, host.bots, key, link.bot)
      : linkedChat(workspace.worktreeId, link)
    return 'outcome' in chat
      ? chat
      : ((await resumeRefusal(message, host.chat, chat.sessionId, { workspace, link })) ??
          this.deliverToChat(host, key, chat, message, signal, prepared))
  }
}
