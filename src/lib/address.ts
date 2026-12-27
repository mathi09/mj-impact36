import { isIPv4, isIPv6 } from "node:net";

/**
 * The network address a request came from, as the web server in front of this
 * application reports it. When there are several, the last one was added by
 * that web server; the others may have been made up by the sender.
 *
 * One household or office holds a whole block of the newer IPv6 addresses, so
 * those are shortened to the block. Null when there is no usable address.
 */
export function clientAddress(header: string | null | undefined): string | null {
  const last = (header ?? "").split(",").at(-1)!.trim();
  const bare = last.replace(/^\[(.*)\](:\d+)?$/, "$1").replace(/%.*$/, "");
  const old = bare.replace(/^::ffff:(?=\d+\.)/i, "").replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, "$1");
  if (isIPv4(old)) return old;
  if (!isIPv6(bare)) return null;
  const [head = "", tail] = bare.toLowerCase().split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(":") : [];
    while (groups.length + rest.length < 8) groups.push("0");
    groups.push(...rest);
  }
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}
