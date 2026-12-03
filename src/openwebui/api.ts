/** Typed access to the agents-openwebui-connector web listener, over the `openwebui` backend's base path. */
import { requestAt } from '../api/client'
import { backendBase } from '../config/backends'

/** What `GET /sessions/{id}/channel` answers: the Open WebUI channel of the session (created on first call). */
export interface ChannelView {
  url: string
}

export const getChannel = (sessionId: string) =>
  requestAt<ChannelView>(backendBase('openwebui'), 'GET', `/sessions/${encodeURIComponent(sessionId)}/channel`)
