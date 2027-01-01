// Typed wrappers for the C# API (backend/Zhadina.Api/Features).
// Requests are same-origin; next.config.ts rewrites /api/* to the backend.

export type User = { id: string; email: string };

// Matches the member names of the C# AccountType enum, which is what the API stores and sends.
export type AccountType =
  | "Bank"
  | "Cash"
  | "Investment"
  | "RothIra"
  | "TraditionalIra"
  | "Retirement401k"
  | "CreditCard"
  | "Other";

// Matches the C# AccountPurpose enum. Spending is what an account is when neither savings nor investment is ticked.
export type AccountPurpose = "Spending" | "Savings" | "Investment";

export type Account = { id: string; name: string; type: AccountType; balance: number; purpose: AccountPurpose };

// type is "" and balance is null when left empty, so the backend's validation can report them.
export type AccountInput = {
  name: string;
  type: AccountType | "";
  balance: number | null;
  purpose: AccountPurpose;
};

// Matches the member names of the C# AssetType enum, like AccountType.
export type AssetType =
  | "Vehicle"
  | "RealEstate"
  | "Electronics"
  | "Furniture"
  | "Jewelry"
  | "Collectibles"
  | "Other";

// Something the user owns, such as a car. value is never negative.
export type Asset = { id: string; name: string; type: AssetType; value: number };

// type is "" and value is null when left empty, so the backend's validation can report them.
export type AssetInput = { name: string; type: AssetType | ""; value: number | null };

// Matches the C# TransactionKind enum.
export type TransactionKind = "Expense" | "Income" | "Transfer";

export type Category = {
  id: string;
  kind: Exclude<TransactionKind, "Transfer">;
  name: string;
  transactionCount: number;
};

// accountId is the account the money leaves on a transfer; toAccountId is set only on transfers.
// date is "YYYY-MM-DD", a calendar day with no time zone.
export type Transaction = {
  id: string;
  kind: TransactionKind;
  accountId: string;
  toAccountId: string | null;
  amount: number;
  date: string;
  categoryId: string | null;
  description: string | null;
};

export type TransactionPage = { transactions: Transaction[]; page: number; totalPages: number };

// accountId is "" and amount null when left empty, so the backend's validation can report them.
export type TransactionInput = Omit<Transaction, "id" | "amount" | "description"> & {
  amount: number | null;
  description: string;
};

// Saving answers with the accounts it touched, at their new balances.
export type TransactionChange = { transaction: Transaction; accounts: Account[] };

export type Settings = { priorEarnings: number | null; includeCashInSavings: boolean };

export type FieldErrors = Partial<Record<string, string[]>>;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fieldErrors: FieldErrors = {},
  ) {
    super(message);
  }
}

const FALLBACK_MESSAGES: Record<number, string> = {
  404: "This no longer exists. Reload the page to see the latest.",
  429: "Too many attempts. Wait a minute and try again.",
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
  });

  if (response.ok) {
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  // The backend answers errors with RFC 7807 ProblemDetails.
  const problem = await response.json().catch(() => ({}));
  throw new ApiError(
    response.status,
    FALLBACK_MESSAGES[response.status] ?? problem.detail ?? problem.title ?? "Something went wrong.",
    problem.errors ?? {},
  );
}

const send = <T>(method: string, path: string, body?: unknown) =>
  request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export const signUp = (email: string, password: string) =>
  send<User>("POST", "/api/auth/sign-up", { email, password });
export const login = (email: string, password: string) => send<User>("POST", "/api/auth/login", { email, password });
export const signOut = () => send<void>("POST", "/api/auth/sign-out");
export const me = () => request<User>("/api/auth/me");

export const listAccounts = (displayOrder = false) =>
  request<Account[]>(displayOrder ? "/api/accounts?displayOrder=true" : "/api/accounts");
export const saveAccountOrder = (accountIds: string[]) =>
  send<void>("PUT", "/api/accounts/order", { accountIds });
export const getDashboardCardOrder = () => request<string[]>("/api/dashboard/card-order");
export const saveDashboardCardOrder = (cardIds: string[]) =>
  send<void>("PUT", "/api/dashboard/card-order", { cardIds });
export const createAccount = (input: AccountInput) =>
  send<Account>("POST", "/api/accounts", input);
export const updateAccount = (id: string, input: AccountInput) =>
  send<Account>("PUT", `/api/accounts/${id}`, input);
export const deleteAccount = (id: string) => send<void>("DELETE", `/api/accounts/${id}`);

export const listAssets = () => request<Asset[]>("/api/assets");
export const createAsset = (input: AssetInput) => send<Asset>("POST", "/api/assets", input);
export const updateAsset = (id: string, input: AssetInput) => send<Asset>("PUT", `/api/assets/${id}`, input);
export const deleteAsset = (id: string) => send<void>("DELETE", `/api/assets/${id}`);

export const listTransactions = () => request<Transaction[]>("/api/transactions");
export const getTransactionPage = (page: number) => request<TransactionPage>(`/api/transactions/pages/${page}`);
export const createTransaction = (input: TransactionInput) =>
  send<TransactionChange>("POST", "/api/transactions", input);
export const updateTransaction = (id: string, input: TransactionInput) =>
  send<TransactionChange>("PUT", `/api/transactions/${id}`, input);
export const deleteTransaction = (id: string) =>
  send<{ accounts: Account[] }>("DELETE", `/api/transactions/${id}`);

export const listCategories = () => request<Category[]>("/api/categories");
export const createCategory = (kind: Category["kind"], name: string) =>
  send<Category>("POST", "/api/categories", { kind, name });
export const renameCategory = (id: string, name: string) => send<Category>("PUT", `/api/categories/${id}`, { name });
export const deleteCategory = (id: string) => send<void>("DELETE", `/api/categories/${id}`);

export const getSettings = () => request<Settings>("/api/settings");
export const updateSettings = (settings: Settings) => send<Settings>("PUT", "/api/settings", settings);

export const resetAccount = () => send<void>("POST", "/api/reset/account");
export const resetSettings = () => send<void>("POST", "/api/reset/settings");
