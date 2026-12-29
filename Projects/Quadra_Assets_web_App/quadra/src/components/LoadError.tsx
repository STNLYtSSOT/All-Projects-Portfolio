interface LoadErrorProps {
  message: string;
  onRetry: () => void;
}

/** Shown in place of a list when it could not be loaded, so a failed load never looks like an empty one. */
export default function LoadError({ message, onRetry }: LoadErrorProps) {
  return (
    <p role="alert" className="text-xs text-soft text-center py-8 px-4">
      {message}{' '}
      <button type="button" onClick={onRetry} className="font-bold text-indigo-500 hover:underline cursor-pointer">Try again</button>
    </p>
  );
}
