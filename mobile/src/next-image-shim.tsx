import type { ImgHTMLAttributes } from 'react'

type Props = ImgHTMLAttributes<HTMLImageElement> & {
  unoptimized?: boolean
  priority?: boolean
  fill?: boolean
}

export default function NextImageShim({ unoptimized, priority, fill, ...rest }: Props) {
  void unoptimized
  void priority
  void fill
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...rest} alt={rest.alt ?? ''} />
}
