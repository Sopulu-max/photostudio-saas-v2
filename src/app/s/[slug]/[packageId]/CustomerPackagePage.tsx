import type { ComponentProps } from 'react';
import Link from 'next/link';
import { PackageOffer } from '@/components/PackageOffer';
import { questionsIn } from '@/weave/packages/elements';
import { BookingForm } from '../BookingForm';

type PackageContent = Omit<ComponentProps<typeof PackageOffer>, 'audience' | 'requestHref'>;

export function CustomerPackagePage({ studioName, slug, packageId, content }: {
  studioName: string;
  slug?: string;
  packageId: string;
  content: PackageContent;
}) {
  return (
    <div className="q-public-package" data-surface="client">
      <header className="q-public-package-bar">
        {slug ? <Link href={`/s/${slug}`} className="q-public-package-studio">{studioName}</Link>
          : <span className="q-public-package-studio">{studioName}</span>}
      </header>
      <PackageOffer {...content} audience="client" requestHref="#package-request" />
      <section className="q-public-package-request" id="package-request" aria-labelledby="package-request-title" tabIndex={-1}>
        <div className="q-public-package-request-inner">
          <h2 className="q-public-package-request-title" id="package-request-title">Request this package</h2>
          <BookingForm slug={slug ?? ''} studioName={studioName} packages={[]} media={[]} fixedPackageId={packageId}
            preview={!slug} packageQuestions={questionsIn(content.elements)} />
        </div>
      </section>
    </div>
  );
}
