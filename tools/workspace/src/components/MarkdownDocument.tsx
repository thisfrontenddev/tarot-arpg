import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import './documents.css'
import { ZoomImage } from './ImagePreview'

export function MarkdownView({ text, baseUrl }: { text: string; baseUrl?: string }) {
  // The viewer supplies /files/...; URL's base must be absolute.
  const base = baseUrl ? new URL(baseUrl, window.location.href).href : undefined
  return <article className="mak-markdown"><Markdown remarkPlugins={[remarkGfm]} components={{
    a: ({ href, children }) => <a href={href?.startsWith('#') ? href : href && base ? new URL(href, base).href : href} target={href?.startsWith('#') ? undefined : '_blank'} rel="noreferrer">{children}</a>,
    img: ({ src, alt }) => <ZoomImage src={typeof src === 'string' ? base ? new URL(src, base).href : src : undefined} alt={alt} />,
  }}>{text}</Markdown></article>
}
