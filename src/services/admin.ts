import { supabase } from './supabase';

/**
 * Asks the database whether the signed-in user is an admin (the `is_admin` SQL function).
 * Any error counts as "not an admin", so a missing function or no connection hides admin tools.
 */
export async function checkIsAdmin(): Promise<boolean> {
  const { data: isAdmin, error } = await supabase.rpc('is_admin');
  if (error) {
    console.log('Admin check failed:', error.message);
    return false;
  }
  return isAdmin === true;
}
