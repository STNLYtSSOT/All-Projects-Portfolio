#include <iostream>
/*
Write a function that accepts an array of 10 integers (between 0 and 9)
,that returns a string of those numbers in the form of a phone number.
Example
create_phone_number(&(1,2,3,4,5,6,7,8,9,0)); // returns "(123) 456-7890"
*/

using namespace std;

int main(){
	


	cout << endl;
	return 0;
}
//Section 11 -Passing Arrays to Functions
 void print_array(const int arr[], size_t size);
 void set_array(int arr[], size_t size, int value);

 void print_array(const int arr[], size_t size){ //const
       for(size_t i{0}; i < size; ++i)
		 cout << arr[i] << " ";
	 cout << endl;
	 
 }

 // set each array element to value
 void set_array(int arr[], size_t size, int value){
     for (size_t i{0}; i < size; ++i)
		 arr[i] = value;
 }
 //Section 11 - Passing Arrays to Functions
  int my_scores[] {100,98,90,86,84};

  print_array(my_scores, 5);
  set_array(my_scores, 5, 100);
  print_array(my_scores, 5);
  print_array(my_scores, 5);
  

  //Section 12 - Relationship Between Arrays and Pointers
 int scores[] {100,95,89};

 cout << "Value of scores: " << scores << endl;

 int *score_ptr{scores};
 cout <<"Value of score_ptr: " <<score_ptr << endl


      << "\nArray subscript notation---------------------------" << endl
      << scores[0] << endl
      << scores[1] << endl
      << scores[2] << endl


      <<"\nPointer subscript notation-----------------------" << endl
      << score_ptr[0] << endl
      << score_ptr[1] << endl
      << score_ptr[2] << endl


      <<"\nPointer offset notation--------------------------" << endl
      << *score_ptr << endl
      << *(score_ptr +1) << endl
      << *(score_ptr +2) << endl



      <<"\nArray offset notation-----------------------------" << endl
      << *scores <<endl
      << *(scores + 1) << endl
      << *(scores + 2) << endl;

