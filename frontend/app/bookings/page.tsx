import { redirect } from 'next/navigation';

// Bookings now live on the shop page, next to classes. Old links land there.
export default function BookingsRedirect() {
  redirect('/shop');
}
