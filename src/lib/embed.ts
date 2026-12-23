const EMBED_PATH = /^\/embed\/([^/]+)\/?$/

export function embedShareToken(pathname = window.location.pathname): string | null {
  const match = pathname.match(EMBED_PATH)
  if (!match?.[1]) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

export function isEmbedPath(pathname = window.location.pathname): boolean {
  return embedShareToken(pathname) !== null
}

export function embedUrl(token: string, origin = window.location.origin): string {
  return `${origin}/embed/${encodeURIComponent(token)}`
}

export function embedIframeSnippet(token: string, title: string, origin = window.location.origin): string {
  const src = embedUrl(token, origin)
  const safeTitle = title.replaceAll('"', '&quot;')
  return `<iframe src="${src}" title="${safeTitle}" style="width:100%;height:480px;border:0" allowfullscreen></iframe>`
}
