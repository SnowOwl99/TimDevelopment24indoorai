import { UnderConstruction } from '@/components/UnderConstruction'

export default function NotFound() {
  return (
    <UnderConstruction
      title="This Route Is Not Available Yet"
      message="This route is currently under construction or not yet published. The page structure is in progress for go-live."
      showBackButton
    />
  )
}
