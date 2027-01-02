'use client';

import { useEffect } from 'react';

type ShareRedirectClientProps = {
  targetUrl: string;
};

export default function ShareRedirectClient({ targetUrl }: ShareRedirectClientProps) {
  useEffect(() => {
    window.location.replace(targetUrl);
  }, [targetUrl]);

  return null;
}
