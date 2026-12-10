export interface SslConfig {
  rejectUnauthorized: boolean;
}

export function sslForConnection(connectionString: string): SslConfig | undefined {
  try {
    const host = new URL(connectionString).hostname;
    return host !== 'localhost' && host !== '127.0.0.1' ? { rejectUnauthorized: false } : undefined;
  } catch {
    return { rejectUnauthorized: false };
  }
}
