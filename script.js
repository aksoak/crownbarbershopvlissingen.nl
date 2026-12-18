const bookingForm = document.querySelector("#booking-form");
const dateInput = document.querySelector("#date");
const barberInput = document.querySelector("#barber");
const timeInput = document.querySelector("#time");
const timeGrid = document.querySelector("#time-grid");
const formMessage = document.querySelector("#form-message");
const menuButton = document.querySelector(".menu-button");
const navLinks = document.querySelector(".nav-links");
const bookingButton = bookingForm.querySelector('button[type="submit"]');

const supabaseClient = window.supabase.createClient(
  "https://sikjskzsltdltdyqhxpr.supabase.co",
  "sb_publishable_gLrJEkBqPIKkrSpef801BA_-NImCNog",
);
const emailServiceId = "service_8w20r1x";
const emailTemplateId = "template_tqmsphl";
const emailPublicKey = "4i49RnJyGOFEzGEm-";

emailjs.init({ publicKey: emailPublicKey });

const timeSlots = [
  "09:00",
  "09:30",
  "10:00",
  "10:30",
  "11:00",
  "11:30",
  "12:30",
  "13:00",
  "13:30",
  "14:00",
  "14:30",
  "15:00",
  "15:30",
  "16:00",
  "16:30",
  "17:00",
  "17:30",
];

function toLocalDateString(date) {
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return offsetDate.toISOString().split("T")[0];
}

function describeError(error) {
  if (error && typeof error === "object") {
    if (typeof error.text === "string") {
      return error.text;
    }
    if (typeof error.message === "string") {
      return error.message;
    }
    if (typeof error.code === "string") {
      return `foutcode ${error.code}`;
    }
  }
  return typeof error === "string" ? error : "onbekende fout";
}

const today = new Date();
const lastBookingDate = new Date(today);
const targetMonth = today.getMonth() + 1;
lastBookingDate.setMonth(targetMonth);
if (lastBookingDate.getMonth() !== ((targetMonth + 12) % 12)) {
  lastBookingDate.setDate(0);
}

dateInput.min = toLocalDateString(today);
dateInput.max = toLocalDateString(lastBookingDate);

async function renderTimes() {
  const selectedDate = dateInput.value;
  const selectedBarber = barberInput.value;
  timeGrid.replaceChildren();
  timeInput.value = "";
  bookingButton.disabled = false;

  try {
    const { data: statusRows, error: statusError } =
      await supabaseClient.rpc("get_booking_status");
    if (!statusError) {
      const status = Array.isArray(statusRows) ? statusRows[0] : statusRows;
      if (status?.fully_booked) {
        const notice = document.createElement("p");
        notice.textContent = "Volgeboekt: de maandelijkse limiet is bereikt.";
        timeGrid.append(notice);
        bookingButton.disabled = true;
        formMessage.textContent =
          "Crown Barbershop is voor deze maand volgeboekt.";
        formMessage.style.color = "#b54444";
        return;
      }
    }
  } catch (error) {
    console.error("Could not load booking status:", error);
  }

  if (!selectedBarber) {
    const notice = document.createElement("p");
    notice.textContent = "Kies eerst een kapper.";
    timeGrid.append(notice);
    return;
  }

  if (!selectedDate) {
    const notice = document.createElement("p");
    notice.textContent = "Kies eerst een datum.";
    timeGrid.append(notice);
    return;
  }

  const selectedDay = new Date(`${selectedDate}T12:00:00`).getDay();

  if (selectedDay === 0) {
    const notice = document.createElement("p");
    notice.textContent = "Zondag zijn wij gesloten.";
    timeGrid.append(notice);
    return;
  }

  const loadingMessage = document.createElement("p");
  loadingMessage.textContent = "Beschikbare tijden laden...";
  timeGrid.append(loadingMessage);

  let bookedSlots;
  try {
    const { data, error } = await supabaseClient.rpc("get_booked_slots", {
      p_date: selectedDate,
      p_barber: selectedBarber,
    });
    if (error) {
      throw error;
    }
    if (!Array.isArray(data)) {
      throw new Error("Availability response was not a list.");
    }
    bookedSlots = data;
  } catch (error) {
    if (dateInput.value !== selectedDate || barberInput.value !== selectedBarber) {
      return;
    }
    timeGrid.replaceChildren();
    const notice = document.createElement("p");
    notice.textContent = "Beschikbare tijden laden is niet gelukt. Probeer opnieuw.";
    timeGrid.append(notice);
    console.error("Could not load appointment availability:", error);
    return;
  }

  if (dateInput.value !== selectedDate || barberInput.value !== selectedBarber) {
    return;
  }

  timeGrid.replaceChildren();

  timeSlots.forEach((time) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "time-button";
    button.textContent = time;

    const isBooked = bookedSlots.some((slot) => slot.appointment_time === time);

    if (isBooked) {
      button.disabled = true;
      button.setAttribute("aria-label", `${time} is bezet`);
    } else {
      button.addEventListener("click", () => {
        document.querySelectorAll(".time-button").forEach((item) => {
          item.classList.remove("selected");
        });
        button.classList.add("selected");
        timeInput.value = time;
        formMessage.textContent = "";
      });
    }

    timeGrid.append(button);
  });
}

dateInput.addEventListener("change", () => {
  if (dateInput.value > dateInput.max) {
    formMessage.textContent =
      "Je kunt maximaal één maand van tevoren een afspraak inplannen.";
    formMessage.style.color = "#b54444";
  } else {
    formMessage.textContent = "";
  }
  renderTimes();
});
barberInput.addEventListener("change", renderTimes);
renderTimes();

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (bookingButton.disabled) {
    return;
  }

  if (dateInput.value > dateInput.max) {
    formMessage.textContent =
      "Je kunt maximaal één maand van tevoren een afspraak inplannen.";
    formMessage.style.color = "#b54444";
    return;
  }

  if (!timeInput.value) {
    formMessage.textContent = "Kies eerst een beschikbaar tijdstip.";
    formMessage.style.color = "#b54444";
    return;
  }

  const formData = new FormData(bookingForm);
  const booking = {
    name: formData.get("name").trim(),
    email: formData.get("email").trim(),
    service: formData.get("service"),
    barber: formData.get("barber"),
    date: formData.get("date"),
    time: formData.get("time"),
  };

  bookingButton.disabled = true;
  formMessage.textContent = "Afspraak wordt ingepland...";
  formMessage.style.color = "#666";
  let appointmentReserved = false;
  let failureStage = "reserveren";

  try {
    const { data: reserved, error } = await supabaseClient.rpc(
      "reserve_appointment",
      {
        p_name: booking.name,
        p_email: booking.email,
        p_service: booking.service,
        p_barber: booking.barber,
        p_date: booking.date,
        p_time: booking.time,
      },
    );

    if (error) {
      throw error;
    }

    if (!reserved) {
      formMessage.textContent = "Dit tijdstip is net geboekt. Kies een ander tijdstip.";
      formMessage.style.color = "#b54444";
      await renderTimes();
      return;
    }
    appointmentReserved = true;

    const barberMessage = {
      to_email: "crownbss1@gmail.com",
      subject: `Nieuwe afspraak: ${booking.barber} op ${booking.date} om ${booking.time}`,
      name: booking.name,
      email: booking.email,
      barber: booking.barber,
      service: booking.service,
      date: booking.date,
      time: booking.time,
      message: `${booking.name} heeft ${booking.service} geboekt op ${booking.date} om ${booking.time}. E-mail klant: ${booking.email}.`,
    };
    const customerMessage = {
      ...barberMessage,
      to_email: booking.email,
      subject: "Je afspraak bij Crown Barbershop is bevestigd",
      message: `Bedankt voor je afspraak, ${booking.name}! Je afspraak bij ${booking.barber} voor ${booking.service} staat ingepland op ${booking.date} om ${booking.time}.`,
    };

    const { data: emailRequestsAllowed, error: emailCounterError } =
      await supabaseClient.rpc("increment_email_requests", { p_count: 2 });
    if (emailCounterError) {
      throw emailCounterError;
    }
    if (!emailRequestsAllowed) {
      throw new Error("De maandelijkse EmailJS-verzoeklimiet is bereikt.");
    }

    failureStage = "e-mail naar de kapper";
    await emailjs.send(emailServiceId, emailTemplateId, barberMessage);
    failureStage = "bevestigingsmail naar de klant";
    await emailjs.send(emailServiceId, emailTemplateId, customerMessage);

    formMessage.textContent =
      `Bedankt ${booking.name}, je afspraak bij ${booking.barber} op ${booking.date} om ${booking.time} is bevestigd. Je ontvangt een e-mail ter bevestiging.`;
    formMessage.style.color = "#27733a";
    bookingForm.reset();
    dateInput.min = toLocalDateString(today);
    dateInput.max = toLocalDateString(lastBookingDate);
    await renderTimes();
    console.info("Appointment confirmation emails sent.");
  } catch (error) {
    if (appointmentReserved) {
      formMessage.textContent =
        `Je afspraak is opgeslagen, maar de ${failureStage} is mislukt: ${describeError(error)}. Je tijdslot staat vast; neem contact op met de barbershop.`;
      bookingForm.reset();
      dateInput.min = toLocalDateString(today);
      dateInput.max = toLocalDateString(lastBookingDate);
      await renderTimes();
    } else {
      formMessage.textContent =
        `Afspraak reserveren is mislukt: ${describeError(error)}. Probeer het opnieuw of neem contact op met de barbershop.`;
    }
    formMessage.style.color = "#b54444";
    console.error("Could not complete the appointment flow:", error);
  }
});

menuButton.addEventListener("click", () => {
  const isOpen = navLinks.classList.toggle("open");
  menuButton.setAttribute("aria-expanded", String(isOpen));
});

navLinks.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    navLinks.classList.remove("open");
    menuButton.setAttribute("aria-expanded", "false");
  });
});