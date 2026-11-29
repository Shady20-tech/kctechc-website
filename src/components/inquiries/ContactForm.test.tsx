import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  ContactForm,
  type ContactFormLabels,
} from "@/components/inquiries/ContactForm";
import type { ServiceOptionsByDepartment } from "@/lib/inquiries/service-options";

/**
 * The contact form's service selector follows the chosen department.
 *
 * The defect this pins: the selector used to be built on the server from a
 * `?department=` query value only. A visitor who opened `/contact` and then chose
 * "Electrical Services" in the form kept an empty service list — the control
 * looked like it filtered and did nothing.
 *
 * The options are passed for every department so the client can switch lists
 * without a page load. These assertions are the contract the server action
 * relies on: a service value always belongs to the department submitted beside
 * it, and changing the department clears a service that no longer applies.
 */
const LABELS: ContactFormLabels = {
  heading: "Send an inquiry",
  intro: "Fields marked with an asterisk are required.",
  nameLabel: "Your name",
  namePlaceholder: "Full name",
  emailLabel: "Email address",
  emailPlaceholder: "you@example.com",
  phoneLabel: "Phone number",
  phoneHint: "Optional.",
  phonePlaceholder: "+237 6XX XXX XXX",
  departmentLabel: "Which department?",
  departmentHint: "Choose the department best placed to answer.",
  departmentGeneral: "General inquiry",
  serviceLabel: "Which service?",
  serviceHint: "Optional. Choose the service this relates to, if any.",
  serviceHintNoDepartment:
    "Choose a department first to see the services it offers.",
  serviceHintNoOptions:
    "This department does not list specific services. Send your message and the team will route it.",
  serviceGeneral: "Not service specific",
  serviceGroupServices: "Services",
  serviceGroupPackages: "Solar packages",
  subjectLabel: "Subject",
  subjectPlaceholder: "A short summary of your inquiry",
  messageLabel: "Your message",
  messagePlaceholder: "Tell us what you need.",
  consentLabel: "I agree to KC Technology Corporation using my details.",
  submit: "Send inquiry",
  submitting: "Sending inquiry…",
  successTitle: "Your inquiry has been received",
  successBody: "Thank you.",
  errorTitle: "We could not send your inquiry",
  errorBody: "Please check the highlighted fields and try again.",
  rateLimitedTitle: "Too many submissions",
  rateLimitedBody: "Please wait a moment.",
  unavailableTitle: "The inquiry form is temporarily unavailable",
  unavailableBody: "Please reach us by phone or email instead.",
  errorSummaryHeading: "Please correct the following",
  referenceLabel: "Reference",
};

const DEPARTMENT_LABELS = {
  "digital-marketing": "Digital Marketing",
  "electrical-services": "Electrical Services",
  "real-estate": "Real Estate",
};

const SERVICE_OPTIONS: ServiceOptionsByDepartment = {
  "digital-marketing": [
    {
      slug: "search-engine-optimisation",
      label: "Search engine optimisation",
      kind: "service",
    },
    { slug: "paid-advertising", label: "Paid advertising", kind: "service" },
  ],
  "electrical-services": [
    {
      slug: "solar-energy-systems",
      label: "Solar energy systems",
      kind: "service",
    },
    { slug: "starter-500", label: "Starter 500", kind: "package" },
    { slug: "home-3kva", label: "Home 3KVA", kind: "package" },
  ],
  "real-estate": [],
};

function renderForm(
  props: {
    defaultDepartment?:
      | "digital-marketing"
      | "electrical-services"
      | "real-estate";
    defaultService?: string;
  } = {},
) {
  render(
    <ContactForm
      locale="en"
      labels={LABELS}
      departmentLabels={DEPARTMENT_LABELS}
      serviceOptionsByDepartment={SERVICE_OPTIONS}
      validationMessages={{}}
      {...props}
    />,
  );

  return {
    department: screen.getByLabelText(
      LABELS.departmentLabel,
    ) as HTMLSelectElement,
    service: screen.getByLabelText(LABELS.serviceLabel) as HTMLSelectElement,
  };
}

describe("ContactForm department-driven service options", () => {
  it("offers no service until a department is chosen", () => {
    const { department, service } = renderForm();

    expect(department.value).toBe("");
    expect(service).toBeDisabled();
    expect(Array.from(service.options).map((option) => option.value)).toEqual([
      "",
    ]);
  });

  it("lists the chosen department's services and its solar packages", () => {
    const { department, service } = renderForm();

    fireEvent.change(department, { target: { value: "electrical-services" } });

    expect(service).not.toBeDisabled();
    expect(Array.from(service.options).map((option) => option.value)).toEqual([
      "",
      "solar-energy-systems",
      "starter-500",
      "home-3kva",
    ]);
    expect(
      Array.from(service.querySelectorAll("optgroup")).map((group) =>
        group.getAttribute("label"),
      ),
    ).toEqual([LABELS.serviceGroupServices, LABELS.serviceGroupPackages]);
  });

  it("replaces the list when the department changes", () => {
    const { department, service } = renderForm();

    fireEvent.change(department, { target: { value: "electrical-services" } });
    fireEvent.change(service, { target: { value: "home-3kva" } });
    expect(service.value).toBe("home-3kva");

    fireEvent.change(department, { target: { value: "digital-marketing" } });

    // The old service belongs to the department that was just replaced, so
    // carrying it over would submit a pair the server cannot resolve.
    expect(service.value).toBe("");
    expect(Array.from(service.options).map((option) => option.value)).toEqual([
      "",
      "search-engine-optimisation",
      "paid-advertising",
    ]);
  });

  it("disables the selector for a department with no services", () => {
    const { department, service } = renderForm();

    fireEvent.change(department, { target: { value: "real-estate" } });

    expect(service).toBeDisabled();
    expect(Array.from(service.options).map((option) => option.value)).toEqual([
      "",
    ]);
  });

  it("explains an empty list differently from an unchosen department", () => {
    const { department } = renderForm();

    // "Choose a department" is advice for a visitor who has not chosen one; it
    // is wrong once Real Estate is selected, which genuinely has no catalogue.
    expect(screen.getByText(LABELS.serviceHintNoDepartment)).toBeDefined();

    fireEvent.change(department, { target: { value: "real-estate" } });

    expect(screen.getByText(LABELS.serviceHintNoOptions)).toBeDefined();
    expect(screen.queryByText(LABELS.serviceHintNoDepartment)).toBeNull();
  });

  it("pre-selects a package from a request-info link", () => {
    const { department, service } = renderForm({
      defaultDepartment: "electrical-services",
      defaultService: "starter-500",
    });

    expect(department.value).toBe("electrical-services");
    expect(service.value).toBe("starter-500");
  });
});
