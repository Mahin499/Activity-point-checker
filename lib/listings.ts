import { eventSchema } from "./model";
// Recheck both the host and registration page before changing the checked date.
// hours is a planning allowance for travel-free study time, not certified duration.
export const listings = [
  eventSchema.parse({
    id: "24c9a513-8ca0-47fb-91a4-8c0901f98704",
    title: "iCDEM 2027 · Diamond and Emergent Materials",
    organizer: "InCent-LGD, IIT Madras",
    place: "IIT Madras Research Park, Chennai, India",
    district: "Chennai",
    mode: "Offline",
    start: "2027-01-27",
    deadline: "2027-01-25",
    checked: "2026-12-19",
    fee: "₹6,250 domestic student fee",
    conditions:
      "27–29 January. Confirm student eligibility and full-time attendance with the organizer. Retain the host certificate for SFA verification.",
    source: "https://www.icdem.org/home",
    link: "https://conf.code.iitm.ac.in/conf/ICDEM_2027/",
    hours: 18,
    points: 5,
    code: "2.5",
    list: "",
  }),
];
