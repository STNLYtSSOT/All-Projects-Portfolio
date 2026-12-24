/**
 * The signed-in user, from GET /auth/me. Sign-in and sign-out update it, and any
 * 401 from the API clears it so the app returns to the sign-in screen.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { can, canAny, canRecordRegister, type LoginRequest, type Permission, type Session, type Register } from '@vednan/shared';
import { api, isApiError } from './api.ts';

export const sessionKey = ['session'] as const;

/** Someone signed in, or nobody any more: whatever was loaded for the last person on this computer goes. */
export function changePerson(qc: QueryClient, session: Session | null) {
  qc.setQueryData(sessionKey, session);
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== sessionKey[0] });
}

export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: async (): Promise<Session | null> => {
      try {
        return await api('me');
      } catch (err) {
        if (isApiError(err, 'UNAUTHENTICATED')) return null;
        throw err;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginRequest) => api('login', { body }),
    onSuccess: (session) => changePerson(qc, session),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api('logout'),
    onSettled: () => changePerson(qc, null),
  });
}

/** Permission check for the signed-in user (UI hiding only; the server enforces). */
export function useCan() {
  const { data } = useSession();
  return {
    can: (p: Permission) => !!data && can(data.user.role, p),
    canAny: (ps: readonly Permission[]) => !!data && canAny(data.user.role, ps),
    canRecord: (r: Register) => !!data && canRecordRegister(data.user.role, r),
  };
}
