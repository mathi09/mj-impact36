import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accountMail, invitationMail, passwordMail } from "@/domain/mail";
import { createMailer } from "@/lib/mailer";
import { startMailCatcher } from "../../scripts/lib/mail-catcher";

const LINK = "https://impact.example/invite/aB3-xyz_0123456789012345678901234567890123";
const invitation = (language: "en" | "ms", organisation = "Yayasan Contoh") =>
  invitationMail({ organisation, language, role: "coach", inviter: "Ujian Pentadbir", link: LINK });

describe("messages", () => {
  it("invites in both languages, the usual one of the organisation first", () => {
    const [en, ms] = [invitation("en"), invitation("ms")];
    expect(en.subject).toBe("Invitation to Yayasan Contoh");
    expect(ms.subject).toBe("Jemputan ke Yayasan Contoh");
    expect(en.text.indexOf("Hello,")).toBe(0);
    expect(ms.text.indexOf("Salam sejahtera,")).toBe(0);
    for (const { text } of [en, ms]) {
      expect(text).toContain("Your role: Coach.");
      expect(text).toContain("Peranan anda: Pembimbing.");
      // Alone on its line, so that every mail program makes it a link.
      expect(text.split("\n").filter((line) => line === LINK)).toHaveLength(2);
      expect(text).not.toMatch(/\{\w+\}/);
    }
  });

  it("sends a link for a new password in the language of the person", () => {
    expect(passwordMail("en", LINK).text).toContain(`\n\n${LINK}\n\n`);
    expect(passwordMail("ms", LINK)).toMatchObject({ subject: "Kata laluan baharu untuk MJ Impact360", text: expect.stringContaining("dalam masa satu jam") });
  });

  it("says what changed and when, in Malaysian time", () => {
    const at = "2027-01-05T16:30:00Z";
    expect(accountMail("en", { what: "password" }, at).text).toContain("was changed on 6 Jan 2027, 00:30.");
    expect(accountMail("ms", { what: "deviceAdded", device: "Telefon saya" }, at).text).toContain('peranti "Telefon saya" telah ditambah');
    expect(accountMail("en", { what: "deviceRemoved", device: "Tablet" }, at).text).toContain('the device "Tablet" was removed');
  });
});

describe("sending", () => {
  let catcher: Awaited<ReturnType<typeof startMailCatcher>>;
  const mailer = (more: { mustEncrypt?: boolean } = {}) => createMailer({ host: "127.0.0.1", port: catcher.ports.smtp, from: "no-reply@impact.example", ...more });
  beforeAll(async () => {
    catcher = await startMailCatcher();
  });
  afterAll(() => catcher.stop());

  it("delivers the text as it was written", async () => {
    const mail = { subject: "Jemputan ke Koperasi Café “Seri”", text: `Salam,\n\n${LINK}${"x".repeat(200)}\n\n.\n..dua titik = tanda sama\nTamat é` };
    await mailer()("coach@example.org", mail);
    const [got] = catcher.caught.filter((m) => m.to === "coach@example.org");
    expect(got).toMatchObject({ from: "no-reply@impact.example", ...mail });
    expect(got!.headers).toContain("From: MJ Impact360 <no-reply@impact.example>");
    expect(got!.headers).toContain("Auto-Submitted: auto-generated");
  });

  it("does not let a name add a recipient or a header", async () => {
    await mailer()("one@example.org", invitation("en", "Contoh\r\nBcc: two@example.org\r\n\r\nLain"));
    expect(catcher.caught.filter((m) => m.to === "two@example.org")).toEqual([]);
    const [got] = catcher.caught.filter((m) => m.to === "one@example.org");
    expect(got!.headers.filter((line) => /^bcc:/i.test(line))).toEqual([]);
    expect(got!.subject).toContain("Invitation to Contoh");
  });

  it("reports an address that the mail server refuses", async () => {
    await expect(mailer()("refused@example.org", passwordMail("en", LINK))).rejects.toMatchObject({ code: "EENVELOPE" });
  });

  it("sends nothing to a server that cannot encrypt, unless it is on this computer", async () => {
    const before = catcher.caught.length;
    await expect(mailer({ mustEncrypt: true })("coach@example.org", passwordMail("en", LINK))).rejects.toMatchObject({ code: "ETLS" });
    expect(catcher.caught).toHaveLength(before);
  });
});
