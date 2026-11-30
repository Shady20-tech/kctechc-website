"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import {
  HoneypotField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui/Form";
import { Spinner } from "@/components/ui/Loading";
import { DEPARTMENTS, type DepartmentSlug } from "@/lib/config/site";
import type {
  ServiceOption,
  ServiceOptionsByDepartment,
} from "@/lib/inquiries/service-options";
import type { Locale } from "@/lib/i18n/locales";
import { submitInquiry } from "@/lib/inquiries/actions";
import type { InquiryState } from "@/lib/validation/inquiry";

export type ContactFormLabels = {
  heading: string;
  intro: string;
  nameLabel: string;
  namePlaceholder: string;
  emailLabel: string;
  emailPlaceholder: string;
  phoneLabel: string;
  phoneHint: string;
  phonePlaceholder: string;
  departmentLabel: string;
  departmentHint: string;
  departmentGeneral: string;
  serviceLabel: string;
  serviceHint: string;
  serviceHintNoDepartment: string;
  serviceHintNoOptions: string;
  serviceGeneral: string;
  serviceGroupServices: string;
  serviceGroupPackages: string;
  subjectLabel: string;
  subjectPlaceholder: string;
  messageLabel: string;
  messagePlaceholder: string;
  consentLabel: string;
  submit: string;
  submitting: string;
  successTitle: string;
  successBody: string;
  errorTitle: string;
  errorBody: string;
  rateLimitedTitle: string;
  rateLimitedBody: string;
  unavailableTitle: string;
  unavailableBody: string;
  errorSummaryHeading: string;
  referenceLabel: string;
};

const INITIAL_STATE: InquiryState = { status: "idle" };

/**
 * Contact / inquiry form.
 *
 * Uses `useActionState` so validation errors and the success receipt survive a
 * server round trip without client state management, and so the form still works
 * with JavaScript unavailable — it is a real `<form>` posting to a server action.
 *
 * Field errors come back as message keys and are resolved through the
 * `validationMessages` map, which keeps the server free of presentation strings.
 */
export function ContactForm({
  locale,
  labels,
  departmentLabels,
  serviceOptionsByDepartment,
  validationMessages,
  defaultDepartment,
  defaultService,
  defaultName,
  defaultEmail,
  defaultSubject,
  defaultMessage,
}: {
  locale: Locale;
  labels: ContactFormLabels;
  departmentLabels: Record<DepartmentSlug, string>;
  serviceOptionsByDepartment: ServiceOptionsByDepartment;
  validationMessages: Record<string, string>;
  defaultDepartment?: DepartmentSlug;
  defaultService?: string;
  /** Pre-filled subject/message, e.g. from a `?package=` request-info link. */
  defaultSubject?: string;
  /**
   * The signed-in visitor's own name and address. An enquiry now requires an
   * account, so asking for details the account already holds is a form field the
   * visitor has to retype for no reason. Both stay editable: the enquiry may be
   * about somebody else.
   */
  defaultName?: string;
  defaultEmail?: string;
  defaultMessage?: string;
}) {
  const [state, formAction, isPending] = useActionState(
    submitInquiry,
    INITIAL_STATE,
  );

  // The department and its service are held in local state so choosing a
  // department narrows the service list immediately. Without JavaScript the
  // department select still submits; the service list then simply stays as it
  // was rendered, which is the honest fallback rather than a broken control.
  const [department, setDepartment] = useState<string>(defaultDepartment ?? "");
  const [service, setService] = useState<string>(defaultService ?? "");

  const options: readonly ServiceOption[] =
    serviceOptionsByDepartment[department as DepartmentSlug] ?? [];
  const serviceChoices = options.filter((option) => option.kind === "service");
  const packageChoices = options.filter((option) => option.kind === "package");
  const hasOptions = options.length > 0;

  const message = (key: string | undefined) =>
    key
      ? (validationMessages[key] ?? validationMessages.required ?? key)
      : undefined;

  const fieldErrors = state.status === "invalid" ? state.errors : {};

  return (
    <section
      aria-labelledby="inquiry-form-heading"
      className="rounded-card border border-border bg-surface p-6 shadow-card sm:p-8"
    >
      <h2
        id="inquiry-form-heading"
        className="text-xl font-semibold text-ink-900"
      >
        {labels.heading}
      </h2>
      <p className="mt-2 text-sm text-body">{labels.intro}</p>

      {state.status === "success" ? (
        <div className="mt-6">
          <Alert tone="success" title={labels.successTitle}>
            <p>{labels.successBody}</p>
            <p className="mt-2">
              <span className="font-semibold">{labels.referenceLabel}:</span>{" "}
              <span className="font-mono">{state.reference}</span>
            </p>
          </Alert>
        </div>
      ) : null}

      {state.status === "rate_limited" ? (
        <div className="mt-6">
          <Alert tone="warning" title={labels.rateLimitedTitle}>
            {labels.rateLimitedBody}
          </Alert>
        </div>
      ) : null}

      {state.status === "unconfigured" ? (
        <div className="mt-6">
          <Alert tone="info" title={labels.unavailableTitle}>
            {labels.unavailableBody}
          </Alert>
        </div>
      ) : null}

      {state.status === "error" ? (
        <div className="mt-6">
          <Alert tone="error" title={labels.errorTitle}>
            {labels.errorBody}
          </Alert>
        </div>
      ) : null}

      {state.status === "invalid" ? (
        <div className="mt-6">
          <Alert
            tone="error"
            title={labels.errorSummaryHeading}
            id="form-errors"
          >
            {Object.keys(fieldErrors).length > 0 ? (
              <ul className="list-inside list-disc">
                {Object.entries(fieldErrors).map(([field, key]) => (
                  <li key={field}>{message(key)}</li>
                ))}
              </ul>
            ) : (
              // Reached when the only failure is the honeypot, whose field is not
              // rendered back to the visitor. An empty list would be a dead end.
              <p>{labels.errorBody}</p>
            )}
          </Alert>
        </div>
      ) : null}

      <form action={formAction} className="relative mt-6 space-y-5" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <HoneypotField name="companyWebsite" />

        <TextField
          id="fullName"
          name="fullName"
          label={labels.nameLabel}
          placeholder={labels.namePlaceholder}
          defaultValue={defaultName}
          autoComplete="name"
          required
          requiredLabel={validationMessages.required}
          error={message(fieldErrors.fullName)}
        />

        <TextField
          id="email"
          name="email"
          type="email"
          label={labels.emailLabel}
          placeholder={labels.emailPlaceholder}
          defaultValue={defaultEmail}
          autoComplete="email"
          required
          requiredLabel={validationMessages.required}
          error={message(fieldErrors.email)}
        />

        <TextField
          id="phone"
          name="phone"
          type="tel"
          label={labels.phoneLabel}
          placeholder={labels.phonePlaceholder}
          hint={labels.phoneHint}
          autoComplete="tel"
          error={message(fieldErrors.phone)}
        />

        <SelectField
          id="department"
          name="department"
          label={labels.departmentLabel}
          hint={labels.departmentHint}
          value={department}
          onChange={(event) => {
            setDepartment(event.currentTarget.value);
            // A service belongs to the department that was just replaced, so
            // carrying it over would submit a pair the server cannot resolve.
            setService("");
          }}
          error={message(fieldErrors.department)}
        >
          <option value="">{labels.departmentGeneral}</option>
          {DEPARTMENTS.map((entry) => (
            <option key={entry.slug} value={entry.slug}>
              {departmentLabels[entry.slug]}
            </option>
          ))}
        </SelectField>

        <SelectField
          id="service"
          name="service"
          label={labels.serviceLabel}
          hint={
            !department
              ? labels.serviceHintNoDepartment
              : hasOptions
                ? labels.serviceHint
                : labels.serviceHintNoOptions
          }
          value={service}
          disabled={!hasOptions}
          onChange={(event) => setService(event.currentTarget.value)}
          error={message(fieldErrors.service)}
        >
          <option value="">{labels.serviceGeneral}</option>
          {serviceChoices.length > 0 ? (
            <optgroup label={labels.serviceGroupServices}>
              {serviceChoices.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ) : null}
          {packageChoices.length > 0 ? (
            <optgroup label={labels.serviceGroupPackages}>
              {packageChoices.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ) : null}
        </SelectField>

        <TextField
          id="subject"
          name="subject"
          label={labels.subjectLabel}
          placeholder={labels.subjectPlaceholder}
          defaultValue={defaultSubject}
          required
          requiredLabel={validationMessages.required}
          error={message(fieldErrors.subject)}
        />

        <TextAreaField
          id="message"
          name="message"
          label={labels.messageLabel}
          placeholder={labels.messagePlaceholder}
          defaultValue={defaultMessage}
          required
          requiredLabel={validationMessages.required}
          error={message(fieldErrors.message)}
        />

        <div>
          <label htmlFor="consent" className="flex items-start gap-3 text-sm">
            <input
              id="consent"
              name="consent"
              type="checkbox"
              aria-invalid={fieldErrors.consent ? true : undefined}
              aria-describedby={
                fieldErrors.consent ? "consent-error" : undefined
              }
              className="mt-1 h-4 w-4 shrink-0 rounded border-border-strong"
            />
            <span className="text-body">{labels.consentLabel}</span>
          </label>
          {fieldErrors.consent ? (
            <p
              id="consent-error"
              className="mt-1 text-xs font-medium text-red-700"
            >
              {message(fieldErrors.consent)}
            </p>
          ) : null}
        </div>

        <Button type="submit" variant="accent" size="lg" disabled={isPending}>
          {isPending ? (
            <>
              <Spinner label={labels.submitting} />
              {labels.submitting}
            </>
          ) : (
            labels.submit
          )}
        </Button>
      </form>
    </section>
  );
}
