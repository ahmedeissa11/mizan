import { LoginForm } from '@/components/LoginForm';
import { mailerConfigured } from '@/lib/email';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  return <LoginForm emailFlows={mailerConfigured()} />;
}
