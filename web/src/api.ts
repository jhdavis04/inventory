const TOKEN_KEY = 'inventory_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);

export function setToken(token: string | null) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

type Options = { method?: string; body?: unknown };

export async function api<T>(path: string, { method, body }: Options = {}): Promise<T> {
    const token = getToken();

    let res: Response;
    console.log('about to fetch', path);
    try {
        res = await fetch(path, {
            method: method ?? (body === undefined ? 'GET' : 'POST'),
            headers: {
                ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(15_000),
        });
    } catch {
        throw new ApiError(0, 'The server took too long to respond, or could not be reached. Check that the API is running.');
    }

    console.log('fetch returned', res.status);

    if (res.status === 204) return undefined as T;

    let data: unknown = null;
    try {
        data = await res.json();
    } catch {
        // an empty or non-JSON body
    }

    if (!res.ok) {
        // A 401 while logged in means the token expired and will send the user back to the login screen.
        if (res.status === 401 && token) {
            setToken(null);
            window.dispatchEvent(new Event('auth-expired'));
        }
        const detail = (data as { error?: unknown } | null)?.error;
        let message = `Request failed (${res.status})`;
        if (typeof detail === 'string') message = detail;
        else if (detail) message = JSON.stringify(detail);
        else if (res.status >= 500) message = 'The API is not responding. Is the server running?';
        throw new ApiError(res.status, message);
    }
    return data as T;
}