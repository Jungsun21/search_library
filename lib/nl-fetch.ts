import https from "node:https";

function fetchWithNodeHttps(url: string, rejectUnauthorized: boolean): Promise<Response> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);

    const request = https.get(
      {
        hostname: parsed.hostname,
        path: `${parsed.pathname}${parsed.search}`,
        method: "GET",
        headers: { Accept: "application/json" },
        rejectUnauthorized,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          resolve(
            new Response(body, {
              status: response.statusCode ?? 500,
              headers: {
                "Content-Type":
                  response.headers["content-type"] ?? "application/json; charset=utf-8",
              },
            }),
          );
        });
      },
    );

    request.on("error", reject);
  });
}

function isTlsCertificateError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const cause = error.cause as NodeJS.ErrnoException | undefined;
  return (
    cause?.code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    cause?.code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    error.message.includes("certificate")
  );
}

export async function fetchNlSearchApi(url: string): Promise<Response> {
  const skipTlsVerify = process.env.NL_API_TLS_SKIP_VERIFY === "true";

  if (skipTlsVerify) {
    return fetchWithNodeHttps(url, false);
  }

  try {
    return await fetch(url, { cache: "no-store" });
  } catch (error) {
    if (process.env.NODE_ENV === "development" && isTlsCertificateError(error)) {
      return fetchWithNodeHttps(url, false);
    }
    throw error;
  }
}
