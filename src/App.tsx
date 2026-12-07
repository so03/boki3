const plannedFeatures = [
  '学習計画（試験日から逆算したスケジュール）',
  '論点別の問題演習（仕訳・勘定記入・試算表・精算表など）',
  '間違えた問題の復習（間隔反復）',
  '模擬試験（本試験形式・時間計測）',
  '学習記録と弱点分析',
]

export default function App() {
  return (
    <main className="container">
      <h1>簿記3級 学習アプリ</h1>
      <p>日商簿記3級の合格に向けた学習を統括・補助するアプリです。（準備中）</p>
      <h2>予定している機能</h2>
      <ul>
        {plannedFeatures.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </main>
  )
}
