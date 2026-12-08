import Link from "next/link";
import { FiLock } from "react-icons/fi";

export default function NoAccess({ need }: { need: string }) {
  return (
    <div className="card mx-auto max-w-md mt-10 p-8 text-center">
      <FiLock className="mx-auto text-3xl text-ink-3" aria-hidden="true" />
      <h1 className="mt-3 text-lg font-bold">You don&apos;t have access to this page</h1>
      <p className="mt-1 text-sm muted">It is available to the {need}. Ask the club owner if you need it.</p>
      <Link href="/dashboard" className="btn btn-primary mt-5">
        Back to dashboard
      </Link>
    </div>
  );
}
