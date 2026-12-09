/** Settings baked in at build time from config.json (see build.mjs and config.example.json). */
export type Config = {
  /** The Presently website, for "Open Presently" links */
  appUrl: string
  apiUrl: string
  cognitoUserPoolId: string
  cognitoClientId: string
  /**
   * Local development only: sign in like the website's local mode (any password,
   * token "local-<name>"), against a local backend. Never enable for real builds.
   */
  localDevAuth?: boolean
}

declare const __PRESENTLY_CONFIG__: Config

export const config: Config = __PRESENTLY_CONFIG__
