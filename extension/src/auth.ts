/**
 * Sign-in for the extension, using the same Cognito user pool as the website.
 *
 * The extension can't see the website's sign-in, so it has its own. Cognito's tokens
 * are kept in the popup's localStorage, which belongs to the extension (not to any
 * website). The password is only sent to Cognito and never stored. Cognito's refresh
 * token keeps the person signed in for as long as the user pool allows (180 days from
 * sign-in today); the 1-hour token used for API calls is renewed automatically.
 */
import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserPool,
  type CognitoUserSession,
} from 'amazon-cognito-identity-js'
import { config } from './config'

const LOCAL_TOKEN_KEY = 'presently_local_token'

function userPool() {
  return new CognitoUserPool({ UserPoolId: config.cognitoUserPoolId, ClientId: config.cognitoClientId })
}

export async function signIn(email: string, password: string): Promise<void> {
  if (config.localDevAuth) {
    localStorage.setItem(LOCAL_TOKEN_KEY, `local-${email.split('@')[0]}`)
    return
  }

  const user = new CognitoUser({ Username: email, Pool: userPool() })
  await new Promise<void>((resolve, reject) => {
    user.authenticateUser(new AuthenticationDetails({ Username: email, Password: password }), {
      onSuccess: () => resolve(),
      onFailure: (error) => reject(new Error(signInErrorMessage(error))),
      newPasswordRequired: () =>
        reject(new Error('Please finish setting up your account on the Presently website first.')),
    })
  })
}

/** The current sign-in token for API calls, refreshed if needed; null if signed out. */
export async function getIdToken(): Promise<string | null> {
  if (config.localDevAuth) return localStorage.getItem(LOCAL_TOKEN_KEY)

  const user = userPool().getCurrentUser()
  if (!user) return null
  return new Promise((resolve) => {
    user.getSession((error: Error | null, session: CognitoUserSession | null) => {
      resolve(!error && session?.isValid() ? session.getIdToken().getJwtToken() : null)
    })
  })
}

export function signOut(): void {
  if (config.localDevAuth) {
    localStorage.removeItem(LOCAL_TOKEN_KEY)
    return
  }
  userPool().getCurrentUser()?.signOut()
}

function signInErrorMessage(error: { code?: string; name?: string; message?: string }): string {
  switch (error.code ?? error.name) {
    case 'NotAuthorizedException':
    case 'UserNotFoundException':
      return 'Incorrect email or password.'
    case 'UserNotConfirmedException':
      return 'Please confirm your email on the Presently website first.'
    case 'PasswordResetRequiredException':
      return 'Please reset your password on the Presently website first.'
    case 'TooManyRequestsException':
    case 'LimitExceededException':
      return 'Too many attempts. Please wait a minute and try again.'
    default:
      return "Couldn't sign in. Check your connection and try again."
  }
}
