'use client'

import { useEffect, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';

interface RequireAuthProps {
  children: ReactNode;
}

export function RequireAuth({ children }: RequireAuthProps) {
  const { isAuthenticated, isLoading, isMsalLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isMsalLoading && !isAuthenticated) {
      router.push('/'); // Redirect to landing page if not authenticated
    }
  }, [isAuthenticated, isLoading, isMsalLoading, router]);

  if (isLoading || isMsalLoading || !isAuthenticated) {
    // Show loading spinner while checking authentication
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          <p className="text-muted-foreground">Loading user session...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

