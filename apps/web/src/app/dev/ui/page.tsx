import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { BrandLink } from '../../../components/ui/brand-link';
import { Button, ButtonLink } from '../../../components/ui/button';
import { CostButton } from '../../../components/ui/cost-button';
import { Counter } from '../../../components/ui/counter';
import { ErrorMessage } from '../../../components/ui/error-message';
import { GameWindow } from '../../../components/ui/game-window';
import { ICON_NAMES, Icon } from '../../../components/ui/icon';
import { ImageFrame, ImageFrameButton } from '../../../components/ui/image-frame';
import { LoadingMessage } from '../../../components/ui/loading-message';
import { PageBar } from '../../../components/ui/page-bar';
import { Panel } from '../../../components/ui/panel';
import { ProgressBar } from '../../../components/ui/progress-bar';
import { RangeField } from '../../../components/ui/range-field';
import { SelectField } from '../../../components/ui/select-field';
import { SignHeading } from '../../../components/ui/sign-heading';
import { TextField } from '../../../components/ui/text-field';
import { TextPlate } from '../../../components/ui/text-plate';
import { WinterBackdrop } from '../../../components/ui/winter-backdrop';
import { ColorWheelExample } from './color-wheel-example';
import { DialogExample } from './dialog-example';
import { LiveExample } from './live-example';
import { QuantityExample } from './quantity-example';

/** `data-preview` wymusza w CSS wygląd stanu, którego nie da się pokazać bez myszy. */
const BUTTON_STATES = [
  { state: 'normal' },
  { state: 'hover', props: { 'data-preview': 'hover' } },
  { state: 'pressed', props: { 'data-preview': 'pressed' } },
  { state: 'focus', props: { 'data-preview': 'focus' } },
  { state: 'disabled', props: { disabled: true } },
] as const;

const CURSORS = [
  { name: 'arrow', className: 'cursor-(--cursor-arrow)' },
  { name: 'finger', className: 'cursor-(--cursor-finger)' },
  { name: 'mitten-open', className: 'cursor-(--cursor-mitten-open)' },
  { name: 'mitten-half', className: 'cursor-(--cursor-mitten-half)' },
  { name: 'mitten-closed', className: 'cursor-(--cursor-mitten-closed)' },
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-snow-shade/90 px-8 pt-6 pb-9">
      <h2 className="mb-7 border-navy border-b-4 pb-2 font-poster text-2xl uppercase">{title}</h2>
      {children}
    </section>
  );
}

function Specimen({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="font-semibold text-ink-soft text-sm">{caption}</p>
      <div>{children}</div>
    </div>
  );
}

export default function UiPreviewPage() {
  const t = useTranslations('uiPreview');

  const crops = (
    <>
      <option value="wheat">{t('crops.wheat')}</option>
      <option value="potatoes">{t('crops.potatoes')}</option>
      <option value="carrots">{t('crops.carrots')}</option>
      <option value="tomatoes" disabled>
        {t('crops.tomatoes')}
      </option>
    </>
  );

  return (
    <main className="relative isolate min-h-screen">
      <div className="fixed inset-0 -z-10">
        <WinterBackdrop />
      </div>
      <div className="mx-auto flex max-w-[1240px] flex-col gap-10 px-6 pt-16 pb-20">
        <LiveExample>{crops}</LiveExample>

        <header className="rounded-2xl bg-snow-shade/90 px-8 py-6">
          <h1 className="font-poster text-4xl uppercase">{t('title')}</h1>
          <p className="mt-2 max-w-2xl">{t('intro')}</p>
        </header>

        <Section title={t('sections.button')}>
          <div className="grid grid-cols-5 gap-x-4 gap-y-9">
            {(['primary', 'secondary', 'accent'] as const).flatMap((variant) =>
              BUTTON_STATES.map(({ state, ...rest }) => (
                <Specimen key={variant + state} caption={t(`states.${state}`)}>
                  <Button variant={variant} {...('props' in rest ? rest.props : {})}>
                    {t(`button.${variant}`)}
                  </Button>
                </Specimen>
              )),
            )}
          </div>
          <div className="mt-10 flex items-end gap-8">
            <Button size="sm">{t('button.small')}</Button>
            <Button size="md" icon="snowflake">
              {t('button.medium')}
            </Button>
            <Button size="lg" variant="accent" icon="seeds">
              {t('button.large')}
            </Button>
            <Button variant="secondary" icon="close" aria-label={t('button.close')} />
            <Button size="sm" icon="check" aria-label={t('icons.check')} />
            <ButtonLink href="/" variant="secondary" icon="house">
              {t('button.link')}
            </ButtonLink>
          </div>
        </Section>

        <Section title={t('sections.costButton')}>
          <div className="grid grid-cols-3 gap-x-8 gap-y-9">
            {BUTTON_STATES.map(({ state, ...rest }) => (
              <Specimen key={state} caption={t(`states.${state}`)}>
                <CostButton
                  note={t('costButton.owned')}
                  costs={[
                    { icon: 'energy', label: t('costButton.energy'), value: 1 },
                    { icon: 'clock', label: t('costButton.time'), value: '0:30' },
                  ]}
                  {...('props' in rest ? rest.props : {})}
                >
                  {t('crops.potatoes')}
                </CostButton>
              </Specimen>
            ))}
          </div>
        </Section>

        <Section title={t('sections.textField')}>
          <div className="grid grid-cols-3 gap-x-8 gap-y-9">
            <Specimen caption={t('states.normal')}>
              <TextField
                label={t('field.email')}
                icon="mail"
                placeholder={t('field.emailPlaceholder')}
              />
            </Specimen>
            <Specimen caption={t('states.hover')}>
              <TextField
                label={t('field.name')}
                defaultValue={t('field.nameValue')}
                data-preview="hover"
              />
            </Specimen>
            <Specimen caption={t('states.focus')}>
              <TextField
                label={t('field.password')}
                hint={t('field.passwordHint')}
                icon="lock"
                type="password"
                defaultValue="12345678"
                data-preview="focus"
              />
            </Specimen>
            <Specimen caption={t('states.disabled')}>
              <TextField
                label={t('field.name')}
                icon="user"
                defaultValue={t('field.nameValue')}
                disabled
              />
            </Specimen>
            <Specimen caption={t('states.error')}>
              <TextField
                label={t('field.email')}
                icon="mail"
                defaultValue="osada.pl"
                error={t('field.emailError')}
              />
            </Specimen>
          </div>
        </Section>

        <Section title={t('sections.select')}>
          <div className="grid grid-cols-3 gap-x-8 gap-y-9">
            {BUTTON_STATES.map(({ state, ...rest }) => (
              <Specimen key={state} caption={t(`states.${state}`)}>
                <SelectField label={t('field.crop')} {...('props' in rest ? rest.props : {})}>
                  {crops}
                </SelectField>
              </Specimen>
            ))}
            <Specimen caption={t('states.error')}>
              <SelectField label={t('field.crop')} error={t('field.cropError')}>
                {crops}
              </SelectField>
            </Specimen>
          </div>
        </Section>

        <Section title={t('sections.range')}>
          <div className="grid grid-cols-3 gap-x-8 gap-y-9">
            {BUTTON_STATES.map(({ state, ...rest }) => (
              <Specimen key={state} caption={t(`states.${state}`)}>
                <RangeField label={t('field.volume')} {...('props' in rest ? rest.props : {})} />
              </Specimen>
            ))}
            <Specimen caption={t('states.error')}>
              <RangeField
                label={t('field.volume')}
                defaultValue={100}
                error={t('field.volumeError')}
              />
            </Specimen>
          </div>
        </Section>

        <Section title={t('sections.quantity')}>
          <div className="grid grid-cols-3 gap-x-8">
            <Specimen caption={t('states.normal')}>
              <QuantityExample max={12} />
            </Specimen>
            <Specimen caption={t('quantity.single')}>
              <QuantityExample max={1} />
            </Specimen>
            <Specimen caption={t('states.disabled')}>
              <QuantityExample max={12} disabled />
            </Specimen>
          </div>
        </Section>

        <Section title={t('sections.colorWheel')}>
          <div className="grid grid-cols-2 gap-14">
            <Specimen caption={t('states.normal')}>
              <ColorWheelExample />
            </Specimen>
            <Specimen caption={t('states.disabled')}>
              <ColorWheelExample disabled />
            </Specimen>
          </div>
        </Section>

        <Section title={t('sections.window')}>
          <div className="grid grid-cols-2 items-start gap-10 pt-3">
            <GameWindow title={t('window.plain')} headingLevel={3}>
              <p>{t('window.plainText')}</p>
            </GameWindow>
            <GameWindow
              title={t('window.shop')}
              headingLevel={3}
              footer={
                <>
                  <Button variant="secondary">{t('button.secondary')}</Button>
                  <Button variant="accent">{t('button.accent')}</Button>
                </>
              }
            >
              <p>{t('window.shopText')}</p>
            </GameWindow>
          </div>
        </Section>

        <Section title={t('sections.panel')}>
          <div className="w-72">
            <Panel title={t('panel.title')} headingLevel={3}>
              <p>{t('panel.text')}</p>
            </Panel>
          </div>
        </Section>

        <Section title={t('sections.dialog')}>
          <DialogExample />
        </Section>

        <Section title={t('sections.imageFrame')}>
          <div className="grid grid-cols-3 gap-8">
            <ImageFrame src="/gallery/crops.webp" alt={t('imageFrame.alt')} sizes="400px">
              {t('imageFrame.caption')}
            </ImageFrame>
            <ImageFrame drawing={<Icon name="basket" size={84} />} badge={1}>
              {t('imageFrame.drawing')}
            </ImageFrame>
            {BUTTON_STATES.map(({ state, ...rest }) => (
              <Specimen key={state} caption={t(`states.${state}`)}>
                <ImageFrameButton
                  src="/gallery/crops.webp"
                  alt={t('imageFrame.alt')}
                  sizes="400px"
                  {...('props' in rest ? rest.props : {})}
                >
                  {t('imageFrame.button')}
                </ImageFrameButton>
              </Specimen>
            ))}
          </div>
        </Section>

        <Section title={t('sections.signHeading')}>
          <SignHeading>{t('window.plain')}</SignHeading>
        </Section>

        <Section title={t('sections.textPlate')}>
          <TextPlate>{t('type.body')}</TextPlate>
        </Section>

        <Section title={t('sections.pageBar')}>
          {/* Przycięcie trzyma przyklejony nagłówek na miejscu. */}
          <div className="flex flex-col gap-8 *:overflow-hidden">
            <div>
              <PageBar as="header">
                <BrandLink href="#top">{t('sections.brandLink')}</BrandLink>
                <Button size="sm">{t('button.primary')}</Button>
              </PageBar>
            </div>
            <div>
              <PageBar as="footer">
                <p>{t('window.plain')}</p>
              </PageBar>
            </div>
          </div>
        </Section>

        <Section title={t('sections.brandLink')}>
          <div className="grid grid-cols-2 gap-6 rounded-xl bg-cream p-6">
            {BUTTON_STATES.filter(({ state }) => state !== 'disabled').map(({ state, ...rest }) => (
              <Specimen key={state} caption={t(`states.${state}`)}>
                <BrandLink href="#top" {...('props' in rest ? rest.props : {})}>
                  {t('window.plain')}
                </BrandLink>
              </Specimen>
            ))}
          </div>
        </Section>

        <Section title={t('sections.progress')}>
          <div className="grid grid-cols-3 gap-x-10 gap-y-9">
            <Specimen caption={t('states.normal')}>
              <ProgressBar
                icon="energy"
                label={t('progress.energy')}
                value={13}
                max={20}
                valueText="13/20"
              />
            </Specimen>
            <Specimen caption={t('states.normal')}>
              <ProgressBar
                icon="clock"
                label={t('progress.chopping')}
                value={40}
                tone="red"
                valueText="5:58"
              />
            </Specimen>
            <Specimen caption={t('states.normal')}>
              <ProgressBar label={t('progress.growth')} value={100} tone="frost" />
            </Specimen>
            <Specimen caption={t('states.error')}>
              <ProgressBar
                icon="energy"
                label={t('progress.noEnergy')}
                value={0}
                max={20}
                valueText="0/20"
                error
              />
            </Specimen>
            <Specimen caption={t('states.disabled')}>
              <ProgressBar label={t('progress.growth')} value={55} valueText="55%" disabled />
            </Specimen>
            <Specimen caption={t('progress.floating')}>
              <ProgressBar floating label={t('progress.chopping')} value={40} valueText="5:58" />
            </Specimen>
          </div>
        </Section>

        <Section title={t('sections.counter')}>
          <div className="flex flex-wrap gap-10">
            <Specimen caption={t('states.normal')}>
              <Counter icon="coin" label={t('counter.coins')} value={12450} />
            </Specimen>
            <Specimen caption={t('states.normal')}>
              <Counter icon="energy" label={t('counter.energy')} value={13} max={20} />
            </Specimen>
            <Specimen caption={t('states.error')}>
              <Counter icon="coin" label={t('counter.coins')} value={3} error />
            </Specimen>
            <Specimen caption={t('states.disabled')}>
              <Counter icon="basket" label={t('counter.harvest')} value={0} disabled />
            </Specimen>
          </div>
        </Section>

        <Section title={t('sections.icon')}>
          <ul className="grid grid-cols-8 gap-y-6 text-center text-sm">
            {ICON_NAMES.map((name) => (
              <li key={name} className="flex flex-col items-center gap-2 text-navy">
                <Icon name={name} size={44} />
                <span className="text-ink">{t(`icons.${name}`)}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title={t('sections.error')}>
          <div className="grid grid-cols-2 items-start gap-10">
            <ErrorMessage title={t('error.title')}>{t('error.text')}</ErrorMessage>
            <ErrorMessage
              title={t('error.short')}
              action={
                <Button variant="accent" size="sm">
                  {t('button.retry')}
                </Button>
              }
            />
          </div>
        </Section>

        <Section title={t('sections.loading')}>
          <div className="flex">
            <LoadingMessage>{t('loading')}</LoadingMessage>
          </div>
        </Section>

        <Section title={t('sections.cursors')}>
          <ul className="grid grid-cols-5 gap-4 text-center">
            {CURSORS.map(({ name, className }) => (
              <li key={name} className={`rounded-xl bg-cream px-2 py-8 ${className}`}>
                {t(`cursors.${name}`)}
              </li>
            ))}
          </ul>
        </Section>

        <Section title={t('sections.type')}>
          <p lang="pl" className="font-poster text-4xl uppercase">
            {t('type.poster')}
          </p>
          <p lang="pl" className="mt-3 text-lg">
            {t('type.body')}
          </p>
        </Section>
      </div>
    </main>
  );
}
