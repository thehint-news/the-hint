"use client";

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

export default function ScrollToTop() {
    const pathname = usePathname();

    useEffect(() => {
        // Force scroll to top on pathname change with a slight delay
        // to ensure the new page content has started to render
        const handleScroll = () => {
            // Two-argument form jumps instantly and works on all browsers.
            // `behavior: 'instant'` can throw on older iOS Safari and crash the page.
            window.scrollTo(0, 0);
        };

        // Execute immediately
        handleScroll();

        // Also try a minimal timeout in case layout shifts happen
        const timeoutId = setTimeout(handleScroll, 10);

        return () => clearTimeout(timeoutId);
    }, [pathname]);

    return null;
}
