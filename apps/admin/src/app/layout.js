// apps/admin/src/app/layout.js
import { TextsProvider } from '@/components/TextsProvider';
import { getTexts } from '@/lib/language';
import './globals.css';

export const metadata = { title: 'SportJournal Admin' };

export default async function RootLayout({ children }) {
  const { language } = await getTexts();
  return (
    <html lang={language}>
      <body>
        <TextsProvider language={language}>{children}</TextsProvider>
      </body>
    </html>
  );
}
