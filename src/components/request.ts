export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data as T;
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
