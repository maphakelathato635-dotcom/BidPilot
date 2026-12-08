import { Link } from 'react-router-dom'
import { Button } from '../components/ui'
import { Logo } from '../components/Logo'

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-navy-50 px-6 text-center">
      <Logo />
      <p className="text-[64px] leading-none font-semibold tracking-tight text-navy-200">404</p>
      <h1 className="text-xl font-semibold text-navy-900">This page is not part of the bid</h1>
      <p className="max-w-md text-[13.5px] text-navy-500">
        The page you were looking for does not exist. Head back to your dashboard or the home page.
      </p>
      <div className="flex gap-2">
        <Link to="/app">
          <Button variant="primary">Go to dashboard</Button>
        </Link>
        <Link to="/">
          <Button variant="ghost">Home</Button>
        </Link>
      </div>
    </div>
  )
}
