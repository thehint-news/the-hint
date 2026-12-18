/**
 * Publish Page Layout
 * Private editorial console - not for public access
 * 
 * Security:
 * - noindex, nofollow (never cached by search engines)
 * - Authentication middleware should be added here
 * 
 * This layout is ISOLATED from the main site layout:
 * - No site Header (masthead, ticker)
 * - No site Footer
 */

import type { Metadata } from 'next';
import '../fonts.css';
import '@/app/globals.css';

export const metadata: Metadata = {
    title: 'Publish | The Hint Editorial Console',
    description: 'Private editorial publishing console',
    robots: {
        index: false,
        follow: false,
        nocache: true,
        googleBot: {
            index: false,
            follow: false,
            noimageindex: true,
        },
    },
};

export default function PublishLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    // TODO: Add authentication middleware check here
    // In production, this should:
    // 1. Check for valid session/token
    // 2. Redirect unauthenticated users to login
    // 3. Log access attempts

    return (
        <html lang="kn" className="font-vars-publish">
            <body className="font-vars-latin">
                {children}
            </body>
        </html>
    );
}
