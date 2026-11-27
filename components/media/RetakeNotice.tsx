export function RetakeNotice({ message }: { message: string }) {
  return (
    <p className="notice notice-warning" role="status">
      {message}
    </p>
  );
}