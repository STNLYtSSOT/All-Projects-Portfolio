// functions.invoke() hides the response body of non-2xx replies behind a
// generic message. The Edge Function puts the real reason in { error },
// so pull it back out of the response when it is there.
export const readInvokeError = async (error: unknown): Promise<string> => {
  const response = (error as { context?: Response }).context;
  if (response && typeof response.json === 'function') {
    try {
      const body = await response.json();
      if (body?.error) return String(body.error);
    } catch {
      // fall through to the generic message
    }
  }
  return error instanceof Error ? error.message : 'Unknown error';
};
