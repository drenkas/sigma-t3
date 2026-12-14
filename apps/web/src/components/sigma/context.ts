const start = "\n\n<sigma_context>\n";
const end = "\n</sigma_context>";
const cleared = "Stop using the previous Sigma team and capsule for this thread.";

export function splitSigmaContext(text: string) {
  const index = text.endsWith(end) ? text.lastIndexOf(start) : -1;
  return index < 0
    ? { text, context: null }
    : { text: text.slice(0, index), context: text.slice(index + start.length, -end.length) };
}

export function withSigmaContext(
  text: string,
  history: readonly { role: string; text: string }[],
  team: string,
  capsule: string | undefined,
) {
  // Provider commands must reach the server with their exact arguments.
  if (/^\s*\/\S/.test(text) || splitSigmaContext(text).context !== null) return text;
  const previous = history.findLast(
    (message) => message.role === "user" && message.text.endsWith(end),
  );
  const context = [team, capsule]
    .filter(Boolean)
    .join("\n\n")
    .replaceAll(/<(\/?sigma_context)>/gi, "&lt;$1&gt;");
  if (!context && !previous) return text;
  const next = context
    ? "This replaces the previous Sigma setup. Only the team and task below apply.\n" + context
    : cleared;
  return previous && splitSigmaContext(previous.text).context === next
    ? text
    : text + start + next + end;
}
