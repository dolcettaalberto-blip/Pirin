import { login } from "./actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ failed?: string }> }) {
  const { failed } = await searchParams;
  return (
    <form action={login} className="mx-auto mt-16 max-w-xs space-y-3">
      <h1 className="text-xl font-bold">Pirin Tracker</h1>
      <input
        type="password"
        name="password"
        autoComplete="current-password"
        aria-label="Password"
        placeholder="Password"
        required
        className="w-full rounded-xl bg-surface border border-[var(--hairline)] px-3 py-2.5"
      />
      {failed && <p className="text-[13px] text-ink-2">Wrong password.</p>}
      <button type="submit" className="w-full rounded-xl bg-surface-2 py-2.5 font-semibold">
        Log in
      </button>
    </form>
  );
}
