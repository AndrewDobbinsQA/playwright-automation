import { createAccessAuthenticator } from './access-authentication';
import { COORDINATOR_INSTANCE, createConsoleRouter } from './console-router';
import { createRequestGuard } from './request-security';
import { ExecutionCoordinator, type ExecutionCoordinatorEnv } from './execution-coordinator';

export { ExecutionCoordinator };

interface FetchBinding { fetch(request: Request): Promise<Response> }
interface ConsoleEnv extends ExecutionCoordinatorEnv {
  CONSOLE_ORIGIN: string;
  ACCESS_TEAM_ISSUER: string;
  ACCESS_AUDIENCE: string;
  ACCESS_OWNER_EMAIL: string;
  ACCESS_OWNER_SUBJECT?: string;
  ASSETS: FetchBinding;
  EXECUTION_COORDINATOR: {
    idFromName(name: string): unknown;
    get(id: unknown): FetchBinding;
  };
}

const handlers = new WeakMap<ConsoleEnv, ReturnType<typeof createConsoleRouter>>();

export default {
  fetch(request: Request, env: ConsoleEnv): Promise<Response> {
    let handle = handlers.get(env);
    if (!handle) {
      handle = createConsoleRouter({
        mode: 'live',
        guard: createRequestGuard(env.CONSOLE_ORIGIN, createAccessAuthenticator({
          teamIssuer: env.ACCESS_TEAM_ISSUER, audience: env.ACCESS_AUDIENCE,
          ownerEmail: env.ACCESS_OWNER_EMAIL, ownerSubject: env.ACCESS_OWNER_SUBJECT,
        })),
        asset: assetRequest => env.ASSETS.fetch(assetRequest),
        coordinate: (path, body) => env.EXECUTION_COORDINATOR.get(
          env.EXECUTION_COORDINATOR.idFromName(COORDINATOR_INSTANCE),
        ).fetch(new Request(`https://execution-coordinator.internal${path}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })),
      });
      handlers.set(env, handle);
    }
    return handle(request);
  },
};
