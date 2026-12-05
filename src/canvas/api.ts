import { base, request } from '../api/client'
import type { operations } from '../api/schema'

type ArtifactList =
  operations['list_artifacts_api_v1_projects__slug__artifacts_get']['responses'][200]['content']['application/json']
export type ArtifactMeta = ArtifactList[number]

const enc = encodeURIComponent

/** Metadata of every version of every artifact of the project's gallery. */
export const listArtifacts = (project: string) =>
  request<ArtifactList>('GET', `/projects/${enc(project)}/artifacts`)

/** The orchestrator-served page of one version (sandbox CSP, authenticated by the SSO cookie). */
export const artifactUrl = (project: string, name: string, version: number) =>
  `${base()}/projects/${enc(project)}/artifacts/${enc(name)}/${version}`
