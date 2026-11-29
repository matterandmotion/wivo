import Image from 'next/image'

export default function Home() {
  return (
    <main>
      <section className="hero">
        <h1>Tidewater</h1>
      </section>
      <section className="features">
        <div>
          <h2>Built for the coast</h2>
          <p>Sealed, salt-proof and light enough to carry anywhere.</p>
        </div>
        <Image src="/placeholder.png" width={1200} height={800} alt="" />
      </section>
    </main>
  )
}
