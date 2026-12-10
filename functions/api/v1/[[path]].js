export async function onRequest(context) {
  const url = new URL(context.request.url);
  const workerUrl = 'https://loom-api.tcrcodeless.workers.dev' + url.pathname + url.search;

  const request = new Request(workerUrl, {
    method: context.request.method,
    headers: context.request.headers,
    body: ['GET', 'HEAD'].includes(context.request.method) ? undefined : context.request.body,
    redirect: 'follow',
  });

  return fetch(request);
}
