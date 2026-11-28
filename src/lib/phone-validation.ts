import type { FormEvent } from "react";

export const ADDRESS_PHONE_LENGTH = 10;
export const PHONE_NUMBER_LENGTH = ADDRESS_PHONE_LENGTH;
export const EMAIL_MAX_LENGTH = 254;
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 200;

const emailLocalPart = /^[A-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i;
const emailDomainLabel = /^[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?$/i;

export function isValidEmail(value: unknown): boolean {
  if (typeof value !== "string" || value.length > EMAIL_MAX_LENGTH) return false;
  const email = value.trim();
  const at = email.indexOf("@");
  if (at < 1 || at !== email.lastIndexOf("@")) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || !emailLocalPart.test(local) || domain.length > 253) return false;
  const labels = domain.split(".");
  return labels.length > 1 && labels.every(label => label.length <= 63 && emailDomainLabel.test(label));
}

export function passwordValidationError(value: unknown): string | null {
  if (typeof value !== "string") return "Enter a password.";
  if (value.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters for your password.`;
  if (value.length > PASSWORD_MAX_LENGTH) return `Use no more than ${PASSWORD_MAX_LENGTH} characters for your password.`;
  return null;
}

export function passwordsMatch(password: unknown, confirmation: unknown): boolean {
  return typeof password === "string" && password === confirmation;
}

export function normalizeAddressPhone(value: string): string {
  return value.replace(/\D/g, "").slice(0, ADDRESS_PHONE_LENGTH);
}

export function isValidAddressPhone(value: string): boolean {
  return /^\d{10}$/.test(value);
}

export const normalizePhone = normalizeAddressPhone;
export const isValidPhone = isValidAddressPhone;

export function isValidOptionalPhone(value: unknown): boolean {
  return typeof value === "string" && (!value || isValidPhone(value));
}

export function sanitizePhoneInput(event: FormEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  input.value = normalizePhone(input.value);
  const invalid = input.value.length > 0 && !isValidPhone(input.value);
  input.setAttribute("aria-invalid", String(invalid));
}
