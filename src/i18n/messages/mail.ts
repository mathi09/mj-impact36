import type { SameKeys } from "../types";

/** Email messages. They go to staff and funders, never to participants. */
export const en = {
  mail: {
    greeting: "Hello,",
    invitationSubject: "Invitation to {organisation}",
    invitation: "{inviter} invites you to work with {organisation} in MJ Impact360. Your role: {role}. Open this link and choose a password:",
    invitationEnds: "The link works once, for seven days.",
    ignore: "If you do not know what this is about, you can ignore this message.",
    passwordSubject: "New password for MJ Impact360",
    password: "Somebody asked for a new password for this address. Open this link and choose one:",
    passwordEnds: "The link works once, for one hour. If it was not you, ignore this message. Your password stays as it is.",
    changeSubject: "Your MJ Impact360 account was changed",
    passwordChanged: "The password of your account was changed on {time}.",
    deviceAdded: "Two-step sign-in: the device \"{name}\" was added to your account on {time}.",
    deviceRemoved: "Two-step sign-in: the device \"{name}\" was removed from your account on {time}.",
    notYou: "If it was not you, tell your organisation administrator at once, so that your access can be stopped.",
    automatic: "This message was sent automatically. Nobody reads answers to it.",
  },
};

export const ms: SameKeys<typeof en> = {
  mail: {
    greeting: "Salam sejahtera,",
    invitationSubject: "Jemputan ke {organisation}",
    invitation: "{inviter} menjemput anda bekerja bersama {organisation} dalam MJ Impact360. Peranan anda: {role}. Buka pautan ini dan pilih kata laluan:",
    invitationEnds: "Pautan ini boleh digunakan sekali sahaja, dalam masa tujuh hari.",
    ignore: "Jika anda tidak tahu tentang perkara ini, abaikan sahaja mesej ini.",
    passwordSubject: "Kata laluan baharu untuk MJ Impact360",
    password: "Ada orang meminta kata laluan baharu untuk alamat ini. Buka pautan ini dan pilih kata laluan baharu:",
    passwordEnds: "Pautan ini boleh digunakan sekali sahaja, dalam masa satu jam. Jika bukan anda yang memintanya, abaikan mesej ini. Kata laluan anda tidak berubah.",
    changeSubject: "Akaun MJ Impact360 anda telah diubah",
    passwordChanged: "Kata laluan akaun anda telah ditukar pada {time}.",
    deviceAdded: "Log masuk dua langkah: peranti \"{name}\" telah ditambah pada akaun anda pada {time}.",
    deviceRemoved: "Log masuk dua langkah: peranti \"{name}\" telah dibuang daripada akaun anda pada {time}.",
    notYou: "Jika bukan anda yang melakukannya, beritahu pentadbir organisasi anda dengan segera supaya akses anda boleh dihentikan.",
    automatic: "Mesej ini dihantar secara automatik. Balasan kepadanya tidak dibaca.",
  },
};
