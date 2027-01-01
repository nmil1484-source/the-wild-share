import { useEffect, useState } from 'react'
import { agreementsAPI } from './api'

let loading

/** The documents people accept, by kind. Empty while the server has the feature turned off. */
export function useAgreements() {
  const [documents, setDocuments] = useState({})
  useEffect(() => {
    let active = true
    loading ??= agreementsAPI.getDocuments().then(({ data }) => data)
    loading.then((data) => { if (active) setDocuments(data) }).catch(() => { loading = undefined })
    return () => { active = false }
  }, [])
  return documents
}

/** What the server needs to record an acceptance */
export const answerTo = (document, checks, name) => ({
  fingerprint: document.fingerprint,
  checks: document.checks.map((_, index) => Boolean(checks[index])),
  name,
})

export const allTicked = (document, checks) => document.checks.every((_, index) => checks[index])
