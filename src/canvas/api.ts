import { base, request } from '../api/client'
import type { components } from '../api/schema'

export type ArtifactMeta = components['schemas']['ArtifactMetaOut']

const enc = encodeURIComponent

/** Metadata of every version of every artifact of the project's gallery. */
export const listArtifacts = (project: string) =>
  request<components['schemas']['ArtifactsOut']>('GET', `/projects/${enc(project)}/artifacts`).then((r) => r.artifacts)

/** The orchestrator-served page of one version (sandbox CSP, authenticated by the SSO cookie). */
export const artifactUrl = (project: string, name: string, version: number) =>
  `${base()}/projects/${enc(project)}/artifacts/${enc(name)}/${version}`
