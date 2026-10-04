import { Link, Route, Routes } from 'react-router'
import { Landing } from './pages/Landing'
import { RoomPage } from './pages/RoomPage'

export default function App() {
  return (
    <div className="flex min-h-dvh flex-col items-center px-6 pt-24">
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/r/:id" element={<RoomPage />} />
        <Route
          path="*"
          element={
            <main className="text-center">
              <h1 className="text-xl font-semibold">Nothing here</h1>
              <p className="mt-2 text-neutral-400">
                <Link to="/" className="text-amber-300 underline">
                  Back to the lobby
                </Link>
              </p>
            </main>
          }
        />
      </Routes>
    </div>
  )
}
