import { redirect } from 'next/navigation';

// Old bookmarks must always start at picture selection.
export default function StudentAccountPage() {
  redirect('/student');
}
