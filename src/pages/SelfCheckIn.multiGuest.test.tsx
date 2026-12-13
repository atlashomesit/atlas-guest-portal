import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, test, vi, type Mock } from "vitest";
import SelfCheckIn from "./SelfCheckIn";
import { settle } from "../test/settle";

vi.mock("../components/SEO", () => ({ default: () => null }));

const details = {
  bookingRef: "ATL2026-001234",
  listingName: "Atlas Stay",
  propertyAddress: "123 Beach Road",
  checkinDate: "2026-05-12",
  checkoutDate: "2026-05-14",
  checkinTime: "14:00",
  checkoutTime: "11:00",
  checkinInstructions: "Use door code",
  wifiName: "Atlas_Guest",
  wifiPassword: "secretpassword",
  houseRulesText: "No loud music after 10 PM",
  emergencyContactPhone: "+91 98765 43210",
  doorCode: "1234#",
  idUploadRequired: true,
  houseRulesSignedAt: null,
  guestCount: 2,
  guestName: "Alice Smith",
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/checkin"]}>
      <SelfCheckIn />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("SelfCheckIn mandatory guest count & multi-guest ID verification", () => {
  test("enforces Number of guests as mandatory before continuing to ID step", async () => {
    (global.fetch as Mock).mockResolvedValueOnce(
      new Response(JSON.stringify(details), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    renderPage();

    // Authenticate
    fireEvent.change(screen.getByLabelText("Booking reference"), {
      target: { value: "ATL2026-001234" },
    });
    fireEvent.change(screen.getByLabelText("Last name"), {
      target: { value: "Smith" },
    });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    // On summary step
    await settle();
    expect(screen.getByText("Atlas Stay")).toBeInTheDocument();

    const guestCountInput = screen.getByLabelText(/number of guests \*/i);
    expect(guestCountInput).toBeInTheDocument();
    expect(guestCountInput).toHaveAttribute("required");

    // Clear guest count to test required validation
    fireEvent.change(guestCountInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    // Should display error and remain on summary step
    await settle();
    expect(screen.getByText(/please enter the number of guests/i)).toBeInTheDocument();
    expect(screen.queryByText(/government id verification/i)).not.toBeInTheDocument();
  });

  test("collects and verifies 2 guest IDs when guest count is 2 via real API flow", async () => {
    const tinyPng = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d])],
      "aadhaar-front.png",
      { type: "image/png" },
    );

    (global.fetch as Mock)
      // 1. GET details
      .mockResolvedValueOnce(
        new Response(JSON.stringify(details), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      // 2. Guest 1 DigiLocker initiate -> unavailable (honest failure, no fake verified)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "DigiLocker is not configured." }), {
          status: 503,
          headers: { "content-type": "application/json" },
        }),
      )
      // 3. Guest 1 photo upload fallback
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ fileUrl: "https://blob.example/g1.png" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      // 4. Guest 2 Aadhaar e-KYC OTP send
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, referenceId: "ekyc_ref_guest2" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      // 5. Guest 2 Aadhaar e-KYC OTP verify
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            isSandboxSimulated: false,
            maskedAadhaar: "XXXX-XXXX-9012",
            fullName: "Bob Smith",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    renderPage();

    // Authenticate
    fireEvent.change(screen.getByLabelText("Booking reference"), {
      target: { value: "ATL2026-001234" },
    });
    fireEvent.change(screen.getByLabelText("Last name"), {
      target: { value: "Smith" },
    });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await settle();
    expect(screen.getByText("Atlas Stay")).toBeInTheDocument();

    // Enter guest count = 2 and continue
    const guestCountInput = screen.getByLabelText(/number of guests \*/i);
    fireEvent.change(guestCountInput, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    // Verify ID step rendered with 2 guest cards
    await settle();
    expect(screen.getByText(/government id verification/i)).toBeInTheDocument();
    expect(screen.getByTestId("guest-card-0")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /guest 1 \(primary guest\)/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /guest 2/i })).toBeInTheDocument();

    // Fill Guest 1 details
    fireEvent.change(screen.getByLabelText("Full name (as on ID) *"), {
      target: { value: "Alice Smith" },
    });
    fireEvent.change(screen.getByLabelText("ID type"), {
      target: { value: "Aadhaar" },
    });
    fireEvent.change(screen.getByLabelText("ID number"), {
      target: { value: "123456789012" },
    });

    // Try DigiLocker -> shows honest error, does NOT fake verified
    fireEvent.click(screen.getByTestId("aadhaar-vc-scan-button"));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(/digilocker is not configured/i);
    expect(screen.getByTestId("guest-status-badges-0")).toHaveTextContent(/unverified/i);

    // Fall back to uploading Guest 1 ID photo
    const guest1Card = screen.getByTestId("guest-card-0");
    const guest1FileInput = guest1Card.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    fireEvent.change(guest1FileInput, { target: { files: [tinyPng] } });
    await settle();

    // Fill Guest 2 details with 12-digit Aadhaar for e-KYC OTP
    const guest2Card = screen.getByTestId("guest-card-1");
    const guest2Name = guest2Card.querySelector("#checkin-guest-name-1") as HTMLInputElement;
    const guest2IdType = guest2Card.querySelector("#checkin-id-type-1") as HTMLSelectElement;
    const guest2IdNumber = guest2Card.querySelector("#checkin-id-number-1") as HTMLInputElement;

    fireEvent.change(guest2Name, { target: { value: "Bob Smith" } });
    fireEvent.change(guest2IdType, { target: { value: "Aadhaar" } });
    fireEvent.change(guest2IdNumber, { target: { value: "999988889012" } });

    // Switch Guest 2 to Phone OTP tab
    const phoneOtpTab = within(guest2Card).getByRole("button", { name: /phone otp/i });
    fireEvent.click(phoneOtpTab);

    // Enter phone and send OTP
    const guest2Phone = guest2Card.querySelector("#checkin-phone-1") as HTMLInputElement;
    fireEvent.change(guest2Phone, { target: { value: "9876543210" } });
    const sendOtpBtn = within(guest2Card).getByRole("button", { name: /send otp/i });
    fireEvent.click(sendOtpBtn);

    await settle();
    expect(within(guest2Card).getByText(/otp sent to 9876543210/i)).toBeInTheDocument();

    // Enter 6-digit OTP and verify
    const guest2Otp = guest2Card.querySelector("#checkin-otp-1") as HTMLInputElement;
    fireEvent.change(guest2Otp, { target: { value: "123456" } });
    const verifyOtpBtn = within(guest2Card).getByRole("button", { name: /verify otp/i });
    fireEvent.click(verifyOtpBtn);

    await settle();
    expect(within(guest2Card).getByText(/aadhaar verified via otp/i)).toBeInTheDocument();

    // Click Continue to proceed to house rules (no auto-advance)
    fireEvent.click(screen.getByRole("button", { name: /continue →/i }));
    await settle();
    expect(screen.getByRole("heading", { name: /house rules/i })).toBeInTheDocument();
  });

  test("supports pasting 6-digit OTP, verifies via e-KYC API without auto-advancing, and advances on Continue", async () => {
    (global.fetch as Mock)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ...details, guestCount: 1 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, referenceId: "ekyc_ref_paste" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            isSandboxSimulated: false,
            maskedAadhaar: "XXXX-XXXX-9012",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    renderPage();

    // Authenticate
    fireEvent.change(screen.getByLabelText("Booking reference"), {
      target: { value: "ATL2026-001234" },
    });
    fireEvent.change(screen.getByLabelText("Last name"), {
      target: { value: "Smith" },
    });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await settle();
    expect(screen.getByText("Atlas Stay")).toBeInTheDocument();

    // Continue from summary step
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    // On ID step
    await settle();
    expect(screen.getByText(/government id verification/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Full name (as on ID) *"), {
      target: { value: "Alice Smith" },
    });
    fireEvent.change(screen.getByLabelText("ID type"), {
      target: { value: "Aadhaar" },
    });
    fireEvent.change(screen.getByLabelText("ID number"), {
      target: { value: "123456789012" },
    });

    // Select Phone OTP
    const phoneOtpTab = screen.getByRole("button", { name: /phone otp/i });
    fireEvent.click(phoneOtpTab);

    // Enter phone and send OTP
    const phoneInput = screen.getByLabelText(/phone number connected to id/i);
    fireEvent.change(phoneInput, { target: { value: "9876543210" } });
    fireEvent.click(screen.getByRole("button", { name: /send otp/i }));

    await settle();
    expect(screen.getByText(/otp sent to 9876543210/i)).toBeInTheDocument();

    // Paste 6-digit OTP
    const otpInput = screen.getByLabelText(/enter or paste 6-digit otp/i);
    fireEvent.paste(otpInput, {
      clipboardData: {
        getData: (format: string) => (format === "text" ? "998877" : ""),
      },
    });
    expect((otpInput as HTMLInputElement).value).toBe("998877");

    // Verify OTP: stays on ID step so guest can review details (no 500ms auto-advance)
    fireEvent.click(screen.getByRole("button", { name: /verify otp/i }));
    await settle();
    expect(screen.getByText(/aadhaar verified via otp/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /house rules/i })).not.toBeInTheDocument();

    // Manual Continue advances to House Rules
    fireEvent.click(screen.getByRole("button", { name: /continue →/i }));
    await settle();
    expect(screen.getByRole("heading", { name: /house rules/i })).toBeInTheDocument();
  });
});

