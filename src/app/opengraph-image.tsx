import { shareCardImage } from '@/lib/og-card'
import { homeShareCard, OG_IMAGE_SIZE } from '@/lib/share-cards'

export const runtime = 'nodejs'
export const alt = 'HQS Imobiliare — proprietăți în București'
export const size = OG_IMAGE_SIZE
export const contentType = 'image/png'

export default function Image() {
  return shareCardImage(homeShareCard())
}
