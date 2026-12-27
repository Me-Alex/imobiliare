import { redirect } from 'next/navigation'

export default async function TransactionDetailRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/cont/tranzactii?deal=${encodeURIComponent(id)}`)
}
