import { Link } from "react-router-dom";

const FAQ: { q: string; a: string }[] = [
  {
    q: "What is Cloud Explorer?",
    a: "A searchable reference for the command-line tools of AWS, Azure, Google Cloud, OCI, Alibaba Cloud, IBM Cloud and OVHcloud, with NIST SP 800-53 control mappings.",
  },
  {
    q: "How does Ask work?",
    a: "Type what you want to do in plain language, such as \"list storage buckets\". Cloud Explorer matches it against every command and shows the best result for each cloud. No AI service or account is involved.",
  },
  {
    q: "Are the NIST control mappings official?",
    a: "No. They are rule-based and marked unreviewed until a person reviews them. Use them as a starting point, not as compliance evidence.",
  },
  {
    q: "Does it work offline?",
    a: "The app keeps a copy of commands you have viewed or saved, so those still open without a connection. Searching and Ask need a connection.",
  },
  {
    q: "A command looks wrong or is missing.",
    a: "Command data comes from each provider's published CLI reference and can lag behind new releases. Tell us the cloud and the command and we will look into it.",
  },
  {
    q: "What data do you collect?",
    a: "None about you. See the privacy policy for details.",
  },
];

export function SupportPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">Support</h1>
      <p className="mt-1 text-sm text-zinc-500">Help for the Cloud Explorer website and iOS app.</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
        {FAQ.map((f) => (
          <section key={f.q}>
            <h2 className="mb-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">{f.q}</h2>
            <p>{f.a}</p>
          </section>
        ))}
        <p>
          Read the{" "}
          <Link to="/privacy" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
            privacy policy
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
