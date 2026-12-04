import { Compass } from "lucide-react";
import { Link } from "react-router-dom";

import { EmptyState } from "../components/ui";

export function NotFound({ message }: { message?: string }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-24">
      <EmptyState icon={<Compass className="size-8" />} title="Nothing here">
        <p>{message ?? "That page doesn't exist."}</p>
        <Link to="/" className="mt-4 inline-block font-medium text-sky-600 hover:underline dark:text-sky-400">
          Back to home
        </Link>
      </EmptyState>
    </div>
  );
}
