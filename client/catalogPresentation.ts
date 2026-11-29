export const categories = ['Development', 'AIGC', 'Productivity', 'Business', 'Research', 'Lifestyle', 'Data']

export function starLabel(value: number) {
  if (!Number.isFinite(value) || value < 1000) return String(value ?? 0)
  return `${Math.round(value / (value < 10_000 ? 100 : 1000)) / (value < 10_000 ? 10 : 1)}k`
}

export function foldRepositories<T extends { skill_url: string, repo_name?: string }>(skills: T[], expanded: Set<string>) {
  const counts = new Map<string, number>()
  const hidden = new Map<string, number>()
  const visible = skills.filter(skill => {
    const repo = repositoryKey(skill)
    const count = (counts.get(repo) || 0) + 1
    counts.set(repo, count)
    if (count <= 2) return true
    hidden.set(repo, (hidden.get(repo) || 0) + 1)
    return expanded.has(repo)
  })
  return { visible, hidden }
}

function repositoryKey(skill: { skill_url: string, repo_name?: string }) {
  const url = URL.parse(skill.skill_url)
  if (url?.hostname === 'github.com') return url.pathname.split('/').slice(1, 3).join('/').toLowerCase()
  return skill.repo_name?.toLowerCase() || skill.skill_url
}
