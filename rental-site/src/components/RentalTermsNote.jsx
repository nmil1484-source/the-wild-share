/** Opens in a new tab, so a half-filled booking request stays as it is */
export default function RentalTermsNote() {
  return (
    <p className="text-sm text-muted-foreground">
      Insurance is not included, and the rental terms do not replace it.{' '}
      <a href="/terms" target="_blank" rel="noreferrer" className="underline hover:text-emerald-700">Read the rental terms</a> before you book.
    </p>
  )
}
