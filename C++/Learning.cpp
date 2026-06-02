#include <iostream>
#include <vector>
#include <iomanip>
#include <cstring>
#include <cctype>
#include <string>
#include <cmath>
#include <cstdlib>
#include <ctime>
using namespace std;

/*
 //Section 11 - Default Arguments
 double cal_cost(double base_cost=100, double tax_rate = 0.06, double shipping = 3.50);

 void greeting(string name, string prefix = "Mr.",string suffix = "");

 double cal_cost(double base_cost, double tax_rate, double shipping){
     return base_cost += (base_cost * tax_rate) + shipping;
 }

 void greeting(string name, string prefix, string suffix){
     cout << "Hello " << prefix + " " + name + " " + suffix << endl;

 }
 */


/*
  //Section 11 - Function Parameters and the return Statement
  void pass_by_value1(int num);
  void pass_by_value2(string s);
  void pass_by_value3(vector<string> v);
  void print_vector(vector <string> v);

  void pass_by_value1(int num){
     num = 1000;
  }

  void pass_by_value2(string s){
     s = "Changed";
  }

  void pass_by_value3(vector<string> v){
     v.clear(); //delete all vector elements

  }

  void print_vector(vector <string> v){
     for (auto s:v)
        cout << s << " ";
	 cout << endl;

  }
  */


/*
 //Section 11 - Function Prototypes
 double calc_area_circle(double radius);
 double calc_volume_cylinder(double radius, double height);
 void volume_cylinder();
 void area_circle();
*/


/*
//Section 11 - Function Definition
const double pi {3.14159};

//Section 11
//Function Definition

double calc_area_circle(double radius){
     return pi * radius * radius;
 }


double calc_volume_cylinder(double radius, double height){
     //return pi * radius *radius * height;
     return calc_area_circle(radius)*height;
 }

 void volume_cylinder(){
     double radius{};
     double height{};
     cout <<"\nEnter the radius of the cylinder: ";
     cin >> radius;
     cout <<"\nEnter the height of the cylinder: ";
     cin >> height;

     cout <<"The volume of a cylinder with radius " << radius << " and height " << height << " is " << calc_volume_cylinder(radius,height)<<endl;
 }


  void area_circle(){
     double radius{};
     cout << "\nEnter the radius o fthe circle: ";
     cin >> radius;

     cout << "The area of a circle with radius " << radius << " is " << calc_area_circle(radius) <<endl;

 }
 */


/*
 //Section 11 - Overloading Functions
 void print(int);
 void print(double);
 void print(string);
 void print(string, string);
 void print(vector<string>);

 void print(int num){
     cout << "Printing int: " << num << endl;
 }

 void print(double num){
     cout << "Printing double: " << num << endl;
 }

 void print(string s){
     cout << "Printing string: " << s << endl;
 }

 void print(string s, string t){
     cout << "Printing 2 strings: " << s << " and " << t << endl;
 }

 void print(vector<string> v){
     cout <<"Printing vector of strings: ";
     for (auto s: v)
         cout << s + " ";
	 cout << endl;
 }
 */


/*
 //Section 11 -Passing Arrays to Functions
 void print_array(const int arr[], size_t size);
 void set_array(int arr[], size_t size, int value);

 void print_array(const int arr[], size_t size){ //const
       for(size_t i{0}; i < size; ++i)
		 cout << arr[i] << " ";
	 cout << endl;
	 //arr[0] = 50000; //bug
 }

 // set each array element to value
 void set_array(int arr[], size_t size, int value){
     for (size_t i{0}; i < size; ++i)
		 arr[i] = value;
 }
*/


/*
 //Section 11- Pass by reference
 void pass_by_ref1(int &num);
 void pass_by_ref2(string &s);
 void pass_by_ref3(vector<string> &v);
 void print_vector(const vector<string> &v); //const

 void pass_by_ref1(int &num){
     num = 1000;
 }

 void pass_by_ref2(string &s){
     s = "Changed";
 }

 void pass_by_ref3(vector<string> &v){
     v.clear(); //delete all vector elements
 }

 void print_vector( const vector<string> &v){
     for(auto s:v)
         cout << s << " ";
	 cout << endl;
 }
 */


/*
 //Section 11 - Scoop Rules
 void local_example();
 void global_example();
 void static_local_example();



 int num {300}; // Global variable - declared outside any class or function


 void global_example(){
     cout << "\nGlobal num is: " << num << " in global_example - start" << endl;
     num *= 2;
     cout << "Global num is: " << num << " in global_example - end" << endl;
 }

 void local_example(int x) {
     int num {1000};  //local to local_example
     cout << "\nLocal num is: " << num << " in local_example - start" << endl;
     num = x;
     cout << "Local num is: " << num << " in local_example - end" << endl;
     //num1 in main is not within scope - so it can't be used here
 }

 void static_local_example(){
     static int num {5000};  //local to static_local_example static - retains it value between calls
     cout << "\n Local static num is: " << num << " in static_local_example - start" << endl;
     num += 1000;
     cout << "\n Local static num is: " << num << " in static_local_example - end" << endl;
 }
 */


/*
 //Section 11 - Function Calls Work
 void func2(int &x, int y, int z){
     x += y + z;
 }


 int func1(int a, int b){
     int result {};
     result = a + b;
     func2(result, a,b);
     return result;
 }
*/


/*
 //Section 11 - Recursive Functions
 //Fibonacci
 unsigned long long fibonacci(unsigned long long n);

 unsigned long long fibonacci(unsigned long long n){
     if(n <= 1)
         return n;
	 return fibonacci(n-1) + fibonacci(n-2); // recursion
 }

 unsigned long long factorial(unsigned long long);

 unsigned long long factorial(unsigned long long n){
     if(n==0)
         return 1;      //base case
	 return n * factorial(n-1); // recursive case
 }
*/


int main(){
/*
    // Student data
    int studentID = 15;
    int studentAge = 23;
    float studentFee = 75.25;
    char studentGrade = 'B';

    // Print variables
    cout << "Student ID: " << studentID << endl;
    cout << "Student Age: " << studentAge << endl;
    cout << "Student Fee: " << studentFee << endl;
    cout << "Student Grade: " << studentGrade << endl;

    //cout << myNum << endl ;
    return 0;

    // Create integer variables
    int base = 20;
    int height = 15;
    int area;

    // Calculate the area of a Triangle
    area = 0.5*base * height;

    // Print the variables
    cout << "Base is: " << base << endl;
    cout << "Height is: " << height << endl;
    cout << "Area of the Triangle is: " << area << endl;

    return 0;

    //Creating a Simple user intake system
    int y;
    cout << "Type a number: " ; //Type a number and press enter
    cin >> y; // Get user input from the keyboard
    cout << "Your number is: " << y; // Display the input value

    return 0;

    cout << "\t\t\t\t\t\t A SIMPLE ADDITION CALCULATOR \t\t\t\t\t" << endl;
    int x,y;

    cout << "Enter a number: " << endl;
    cin >> x;

    cout << "Enter another number: " << endl;
    cin >> y;

    sum = x + y;
    cout << "The sum of your numbers is: " << sum << endl;

    return 0;



 int even_numbers[] = {2,4,6,8,10};
 cout << "this is the first element: " << even_numbers[0] << endl;
 cout << "this is the second element: " << even_numbers[1] << endl;

 cin >> even_numbers[2];
 cout << "this is the third element: " << even_numbers[2] << endl;



  vector <char> vowels {'a','e','i','o','u'};
   cout << vowels[2] << endl;
   cout << vowels[4] << endl;


   //This is an initialization not assignment statement
     int num1{10};
     int num2{20};

   //This is an assignment
     num1 = 100;

     cout << "num1 is " << num1 << endl;
     cout << "num2 is " << num2 << endl;

     cout << endl;

    //Convert EUR to USD
    const double usd_per_eur{1.19};

    cout << "Welcome to the EUR to USD converter" << endl;
    cout << "Enter the value in EUR: ";

    double euros{0.0};
    double dollars{0.0};

    cin >> euros;
    dollars = euros * usd_per_eur;

    cout << euros << "euros is equivalent to " << dollars << "dollars" <<endl;

    cout << endl;

   int total{};
   int x{} , y{} , z{};
   const int count{3};

   cout <<"Enter 3 integars seperated by spaces:";
   cin >>x>>y>>z;

   total = x+y+z;

   double average{0.0};

   average = static_cast<double>(total) / count;
   //average = (double)total/count; this is the old style.

   cout << "The 3 numbers were: " << x <<","<< y <<"," << z << endl;
   cout << "The sum of the number is: " << total << endl;
   cout << "The average of the numbers is:" << average << endl;


   bool equal_result {false};
   bool not_equal_result{false};

   int num1{}, num2{};

   cout << boolalpha; //will display true/false instead of 1/0 for booleans

   cout << "Enter two integers seperated by a space: ";
   cin >> num1 >> num2;
   equal_result = (num1 == num2);
   not_equal_result = (num1!= num2);
   cout << "Comparison result(equals): " << equal_result << endl;
   cout << "Comparison result(not equals): " << not_equal_result << endl;


   int num1{}, num2{};
   cout << boolalpha;
   //cout << "Enter two integers seperated by a space: ";
   //cin >> num1 >> num2;

   const int lower{10};
   const int upper{20};

   cout << "\nEnter an integer that is greater than " << lower << ":";
   cin >> num1;
   cout << num1 << " > " << lower << " is " << (num1 > lower) << endl;

   cout << "\nEnter an integer that is less than or equal to " << upper << ":";
   cin >> num1;
   cout << num1 << " <= " << upper << " is " << (num1 <= upper) << endl;


   int num{};
   const int lower{10};
   const int upper{20};

   cout << boolalpha;

   cout << "Enter an integer - the bounds are " << lower << " and " << upper << ": ";
   cin >> num;

   //bool within_bounds{false};

   //within_bounds = (num > lower && num < upper);
   //cout << num << " is between " << lower << " and " << upper << ": " << within_bounds <<endl;

   bool outside_bounds{false};

   outside_bounds = (num < lower || num > upper);
   cout << num << " is outside " << lower << " and " << upper << ": " << outside_bounds <<endl;
*/


/*
 //Section 9 - If Statement
   int num{};
   const int min{10};
   const int max{100};

   cout << "Enter a number between " << min << " and " << max << ": ";
   cin >> num;

   if(num >=min){
     cout << "\n=============if statement 1==========" <<endl;
     cout << num << " is greater than " << min << endl;

     int diff{num - min};
     cout << num << " is " << diff << " greater than " << min << endl;
   }

   if(num <= max){
      cout << "\n=============if statement 2==========" << endl;
      cout << num << " is less than or equal to " << max << endl;

      int diff{max - num};
      cout << num << " is " << diff << " less than " << max <<endl;

   }

   if(num >= min && num <= max){
      cout << "\n=============if statement 3==========" << endl;
       cout << num << " is in range" << endl;
       cout << " This means statement 1 and 2 must also display!!" <<endl;
   }

   if(num == min || num == max){
      cout << "\n=============if statement 4==========" << endl;
      cout << num << " is right on a boundary" <<endl;
      cout << "This means all 4 statements display" << endl;

   }
*/


/*
   //Section 9 - If else statement
   int num{};
   const int target{10};

   cout << "Enter a number and I'll compare it to the target" <<": ";
   cin >> num;

   if(num >= target){
     cout << "\n============================" << endl;
     cout << num << " is greater than or equal to the target" << endl;
     int diff{num - target};
     cout << num << " is " << diff <<" greater than the target" << endl;
   }else{
     cout <<"\n==============================" << endl;
     cout << num << " is less than the target" << endl;
     int diff{target - num};
     cout << num << " is " << diff << " less than the target" <<endl;
   }
   int target1;
   cout << "Can you guess the target: ";
   cin >> target1;

   if(target1 == target){
   cout << "You are right the target is: " << target;
   }else{
   cout << "You guessed wrong try again";
   }
*/


/*
 //Section 9 - Nested If Statement
 int score{};
 cout <<"Enter your score on the exam (0-100): ";
 cin >> score;
 char letter_grade{};

 if(score >= 0 && score <= 100){
  if(score >=
   90)
     letter_grade = 'A';
  else if(score >= 80)
      letter_grade = 'B';
  else if(score >= 70)
      letter_grade = 'C';
  else if(score >= 60)
      letter_grade = 'D';
  else
     letter_grade= 'F';
  cout <<"Your grade is: " <<letter_grade<<endl;
  if(letter_grade=='F')
    cout <<"Sorry, you must repeat the class" <<endl;
  else
    cout <<"Congrats!" <<endl;

 }else{
  cout <<"Sorry, " << score << " is not in range" << endl;
 }

 int length{},width{},height{};
 double base_cost{2.50};

 const int tier1_threshold{100}; //volume
 const int tier2_threshold{50}; //volume

 int max_dimension_length{10}; //inches

 double tier1_surchange{0.10}; //10% extra
 double tier2_surchange{0.20}; //20% extra

 //All dimension must be 10 inches or less


 int package_volume{};


 cout <<"Welcome to the package cost calculator" << endl;
 cout <<"Enter length, width, and height of the package seperated by spaces: ";
 cin >> length >> width >> height;

 if(length > max_dimension_length || width > max_dimension_length || height > max_dimension_length){
  cout << "Sorry, package rejected - dimension exceeded" << endl;
  }
  else{
  double package_cost{};
  package_volume = length * width *height;
  package_cost = base_cost;

  if(package_volume > tier2_threshold){
    package_cost += package_cost * tier2_surchange;
    cout << " adding tier 2 surchange" << endl;
  }else if (package_volume > tier1_threshold){
   package_cost += package_cost * tier1_surchange;
   cout << " adding tier 1 surcharge" << endl;
  }

  cout << "The volume of your package is: " << package_volume << endl;
  cout << "Your package will cost $" <<package_cost << " to ship" << endl;
 }
*/


/*
 //Section 9 - Switch Case Statements
 char letter_grade{};


 cout <<"Enter the letter grade you expect on the exam: ";
 cin >> letter_grade;

 switch(letter_grade){
   case'a':
   case'A':
     cout << "You need a 90 or above, study hard" << endl;
     break;

   case'b':
   case'B':
      cout <<"You need 80-89 for a B, go study" << endl;
      break;

   case'c':
   case'C':
       cout <<"You need 70-79 for an average grade"<< endl;
      break;

   case'd':
   case'D':
       cout <<"Hmm, you should strive for a better grade. All you need a 60-69"<< endl;
       break;

   case'f':
   case'F':
       {
         char confirm{};
         cout << "Are you sure(Y/N): ";
         cin >> confirm;
         if(confirm == 'y' || confirm == 'Y')
             cout << "OK, I guess you didnt study..." << endl;
         else if(confirm == 'n' || confirm == 'N')
             cout <<"Good. go study!" << endl;
         else
             cout << "Illegal choice" << endl;
         break;

       }

   default:
       cout << "That is not a valid grade" << endl;
}

  enum Direction {
   left,right,up,down

  };

  Direction heading{left};

  switch(heading){
      case left:
          cout <<"Going left" << endl;
          break;
      case right:
          cout <<"Going left" << endl;
          break;
      default:
          cout << "OK" << endl;


  }
*/


/*
//Section 9 - Conditional Operator
int num{};

cout << "Enter an integer: ";
cin >> num;

if(num%2 == 0)
  cout << num << " is even" << endl;
else
  cout << num << " is odd" << endl;

cout << num << " is " <<((num%2 == 0) ? "even":"odd") <<endl;


 int num1{},num2{};

 cout <<"Enter two integers seperated by a space: ";
 cin >> num1 >> num2;

 if (num1!= num2){
    cout <<"largest: " <<((num1 > num2) ? num1:num2) << endl;
    cout <<"Smallest: " << ((num1 < num2 ? num1:num2)) << endl;
 }else{
  cout << "The number are the same" << endl;
 }
*/


/*
 //Section 9 - For Loop
 for (int i{1}; i<=10;i++)
         cout <<i <<endl;

  for (int i{1}; i<=10;i+=2)
         cout <<i <<endl;

   for (int i{10}; i>0; i--)
         cout << i << endl;
    cout << "Blastoff!" <<endl;
 for (int i{10}; i<=100; i+=10)
    if(i % 15 ==0)
         cout << i << endl;


  for (int i{1},j{5}; i<=5;++i,++j)
         cout <<i << " + " << j << " = " << (i+j) << endl;


  for (int i{1};i <= 100 ; i++){
         cout <<i;
     if (i % 10 == 0)
         cout << endl;
	 else
	     cout << " ";
   for (int i{1};i <= 100 ; i++){
         cout <<i;
	     cout << ((i % 10 == 0) ? "\n": " ");

  }
    vector <int> nums{10,20,30,40,50};
    for (unsigned i{0}; i < nums.size();i++)
         cout << nums[i] << endl;


 */


/*
 //Section 9
 //Ranged based For Loop

 int scores[]{10,20,30};

 for(auto score:scores)
    cout << score <<endl;

    vector <double> temperatures{87.9,77.9,80.0,72.5};
    double average_temp{};
    double total{};

    for (auto temp: temperatures)
      total += temp;

      if(temperatures.size()!=0)
         average_temp = total / temperatures.size();

	cout << fixed << setprecision(1);
	cout << "Average temperature is " << average_temp << endl;

  for (auto val:{1,2,3,4,5})
    cout << val << endl;

  for(auto c:"This is a test")
   if(c != ' ')
    cout <<c;

    for (auto c: "This is a test")
     if(c == ' ')
       cout <<"\t";
	 else
	   cout << c;

   */


/*
   //Section 9
   //While loop

   //int num{};
   //cout << "Enter a positive integer - start the coutdown: ";
   //cin >> num;

   //while(num > 0){
	//cout << num << endl;
    //--num;

   //}
  //cout << "Blastoff!" << endl;

  int num{};
  cout << "Enter a positive integer tp count up to: ";
  cin >> num;

  int i{1};
  while(num >= i){
     cout << i << endl;
     i++;
  }


  int number{};

  cout <<"Enter an integer less than 100: ";
  cin >> number;

  while (number >= 100){ //!(number < 100)
     cout << "Enter an integer less than 100: ";
     cin >> number;
  }

  cout << "Thanks" << endl;

  bool done{false};
  int number{0};

  while(!done){
     cout << "Enter an integer between 1 and 5: ";
     cin >> number;
     if(number <= 1 || number >= 5)
       cout <<"Out of range try again" <<endl;
	 else{
	     cout <<"Thanks!" << endl;
	     done = true;

	 }

  }
  */


/*
  //Section 9
  //Do while loop


   char selection{};
   do {
       cout <<"\n--------------------------------" <<endl;
       cout <<"1.Do this" <<endl;
       cout <<"2.Do that" <<endl;
       cout <<"3.Do something else" <<endl;
       cout <<"Q.Quit" <<endl;
       cout <<"\nEnter your selection: ";
       cin >> selection;

       if(selection == '1')
         cout <<"You chose 1 - doing this" << endl;
	   else if(selection == '2')
	      cout <<"You chose 2 - doing that" << endl;
	   else if(selection == '3')
		  cout <<"You chose 3 - doing something else" << endl;
	   else if(selection =='Q' || selection == 'q')
	      cout << "Goodbye...."<<endl;
	   else
	      cout <<"Unkwown option...try again..." << endl;
   }while(selection!= 'q' && selection!='Q');
  */


/*
  //Section 9
  //Infinite Loops and Nested Loops
  for (int num{1};num <=10;++num1){
     for(int num2{1};num2<=10;++num2){
         cout << num1 << " * " << num2 << " = " << num1 * num2 << endl;
     }
     cout << "------------------------" << endl;
  }
  */


/*
  //Nested Loops - Histogram

  int num_items{};

  cout << "How many data items do you have? ";
  cin >> num_items;


  vector <int> data{};

  for (int i{1}; i<= num_items; ++i){
     int data_item{};
     cout << "Enter data item " << i << ": ";
     cin >> data_item;
     data.push_back(data_item);
  }
  cout <<"\nDisplaying Histogram" <<endl;
  for (auto val: data){
     for(int i{1}; i<=val;++i){
         if(i%5 == 0)
           cout <<"*";
		 else
		 cout <<"-";
     }
     cout <<endl;


  } */


/*
  //Section 10 - Character functions
  isalpha(c) - for letter
  isalnum(c) - for letter or digit
  isdigit(c) - for digit
  islower(c) - for lowercase letter
  ispirit(c) - for printable character
  ispunct(c) - for punctuation character
  isupper(c) - for uppercase letter
  isspace(c) - for whitespace

  tolower(c) - convert to lower
  toupper(c) - convert to upper
*/





 //Section 10 - Working with C-style Strings
 char first_name[20]{};
 char last_name[20]{};
 char full_name[50]{};
 char temp[50]{};

 //cout <<first_name;

 cout <<"Please enter your first name: ";
 cin >> first_name;

 cout <<"Please enter your last name: ";
 cin >> last_name;
 cout <<"------------------------------"<< endl;

 cout <<"Hello, " << first_name << " your first name has " << strlen(first_name) << " characters" << endl;
 cout <<"and your last name, " << last_name << " has " << strlen(last_name) << " characters" <<endl;

 //strcpy(full_name, first_name);
 //strcat(full_name, " ");
 //strcat(full_name, last_name);
 //cout <<"Your full name is " << full_name << endl;

 //cout << "Enter your full name: ";



 //string s1;
 //cin >> s1;

 //cout << s1 << endl;

 //getline(cin, s1);
 //cout << s1 << endl;

 //getline(cin, s1, 'Y');
 //cout << s1 <<endl;





 //Section 10 - C++ style Strings
 //C++ Strings

 string s0;
 string s1{"Apple"};
 string s2{"Banana"};
 string s3{"Kiwi"};
 string s4{"apple"};
 string s5{s1};
 string s6{s1,0,3};




/*
 //Section 11 - Math examples


 double num{};

 cout << "Enter a number(double): ";
 cin >>num;

 cout <<"The sqrt of " << num << " is: " << sqrt(num) <<endl;
 cout <<"The cubed root of " << num << " is: " << cbrt(num) << endl;

 cout <<"The sine of " << num << " is: " << sin(num) << endl;
 cout <<"The cosine of " << num << " is: " << cos(num) << endl;

 cout <<"The ceil of " << num << " is: " << ceil(num) << endl;
 cout <<"The floor of " << num << " is: " << floor(num) << endl;
 cout <<"The round of " << num << " is: " << round(num) << endl;



 double power{};
 cout << "\nEnter a power to raise " << num << " to: ";
 cin >> power;
 cout << num << " raised to the " << power << " power is: " << pow(num,power) << endl;

 */


/*
 //Section 11 - Random Numbers


 int random_number{};
 size_t count {10}; //number of random numbers to generate
 int min{1};        //lower bound (inclusive)
 int max{6};        //upper bound (inclusive)

 // seed the random number generator
 // if you don't seed the generator you will get the same requence random numbers every run

 cout << "RAND_MAX on my system is: " << RAND_MAX <<endl;
 srand(time(nullptr)); //allows the seeded random number sequence to randomnize

 for (size_t i{1}; i <= count; ++i){
     random_number = rand() % max + min; //generate a random number [min, max]
     cout << random_number << endl;
 }
*/


/*
 //Section 11 - Function Definition

 area_circle();
 volume_cylinder();
 */


/*
 //Section 11
 //Function Parameters and the return Statement
 int num{10};
 int another_num{20};

 cout << "num before calling pass_by_value1: " << num << endl;
 pass_by_value1(num);
 cout << "num after calling pass_by_value1: " << num << endl;

 cout << "\nanother_num before calling pass_by_value1: " << another_num << endl;
 pass_by_value1(another_num);
 cout << "another_num after calling pass_by_value1: " << another_num << endl;

 string name {"Frank"};
 cout << "\nname before calling pass_by_value2: " << name << endl;
 pass_by_value2(name);
 cout << "name after calling pass_by_value2: " << name << endl;

 vector<string> stooges{"Larry", "Moe", "Curly"};
 cout << "\nstooges before calling pass_by_value3: ";
 print_vector(stooges);
 pass_by_value3(stooges);
 cout << "stooges before calling pass_by_value3; ";
 print_vector(stooges);
 */


/*
  //Section 11 - Default Arguments
  double cost{0};
  cost = cal_cost(100.0,0.08,4.25); // will use no defaults 100 + 8 + 4.25

  cout << fixed << setprecision(2);
  cout <<"Cost is: " << cost << endl; //112.25

  cost = cal_cost(100.,0.08);      // will use default shipping 100 + 8 + 3.50
  cout <<"Cost is: " << cost << endl; //111.50

  cost = cal_cost(200.0);        // will use default tax and shipping 200 + 12 + 3.50
  cout <<"Cost is: " << cost << endl;  //215.50


  cost = cal_cost();        // will use default cost, tax and shipping 200 + 12 + 3.50
  cout <<"Cost is: " << cost << endl;  //215.50

  greeting("Glenn Jones", "Dr.","M.D");
  greeting("James Rogers","Professor","Ph.D.");
  greeting("Frank Miller", "Dr.");
  greeting("William Smith");
  greeting("Mary Howard", "Mrs.","Ph.D.");
  */


/*
  //Section 11 - Overloading Functions
  print(100); // int

  print('A'); // character is always promoted to int should print 65 ASCII ('A')

  print(123.5); //double
  print(123.3F); // Float is promoted to double

  print("C+ style string"); // C- style string is converted to a C++ string

  string s {"C++ string"};
  print(s); //C++ string

  print("C-style string", s); // First argument is converted to a C++ string

  vector<string> three_stooges {"Larry","Moe","Curly"};
  print(three_stooges);
  */


/*
  //Section 11 - Passing Arrays to Functions
  int my_scores[] {100,98,90,86,84};

  print_array(my_scores, 5);
  set_array(my_scores, 5, 100);
  print_array(my_scores, 5);
  print_array(my_scores, 5);
  */


/*
  //Section 11 - Pass by reference
  int num{10};
  int another_num{20};

  cout << "num before calling pass_by_ref1: " << num << endl;
  pass_by_ref1(num);
  cout << "num after calling pass_by_ref1: " << num << endl;

  cout << "\nanother_num before calling pass_by_ref1: " << another_num << endl;
  pass_by_ref1(another_num);
  cout << "another_num after calling pass_by_ref1: " << another_num << endl;

  string name{"Frank"};
  cout << "\nname before calling pass_by_ref2: " << name << endl;
  pass_by_ref2(name);
  cout << "name after calling pass_by_ref2: " << name << endl;

  vector<string> stooges {"Larry", "Moe" , "Curly"};
  cout << "\nstooges before calling pass_by_ref3: ";
  print_vector(stooges);
  pass_by_ref3(stooges);
  cout << "stooges after calling pass_by_ref3: ";
  print_vector(stooges);
  */


/*
  //Section 11 - Scope Rules
  int num {100}; //Local to main
  int num1{500}; //Local to main

  cout << "Local num is: " << num << " in main" << endl;

  { //creates a new level of scope
     int num{200}; // local to this inner block
     cout << "Local num is: " << num << " in inner block in main" << endl;
     cout << "Inner block in the main can see out - num1 is: " << num1 << endl;

  }


  cout << "Local num is: " << num << " in main" << endl;

   local_example(10);
   local_example(20);

   global_example();
   global_example();

   static_local_example();
   static_local_example();
   static_local_example();

  */


/*
  //Section 11 - Function Calls Works

  int x{10};
  int y{20};
  int z{};
  z = func1(x,y);
  cout << z << endl;
*/


/*
 //Section 11 - Recursive Functions
 //Fibonacci
 cout << fibonacci(3) << endl; //2
 cout << fibonacci(5) << endl; //5
 cout << fibonacci(30) << endl; //832040
 cout << fibonacci(40) << endl; //102334155

 //Factorial
 cout << factorial(2) << endl; //2
 cout << factorial(3) << endl; // 6
 cout << factorial(8) << endl; // 40320
 cout << factorial(12) << endl; //479001600
 cout << factorial(20) << endl; //2432902008176640000
*/


/*
 //Section 12 - Accessing the Pointer Address and Storing
 int num{10};
 cout << "Value of num is: " << num << endl;
 cout <<"size of num is: " << sizeof num << endl;
 cout <<"Address of num is: " << &num << endl;

 int *p;
 cout <<"\nValue of p is: " << p << endl; //garbage
 cout << "Address of p is: " << &p << endl;
 cout << "size of p is: " << sizeof p << endl;


 p=nullptr;
 cout <<"\nValue of p is: " << p << endl;


 int *p1{nullptr};
 double *p2{nullptr};
 unsigned long long *p3{nullptr};
 vector<string> *p4{nullptr};
 string *p5{nullptr};


 cout <<"\nsizeof p1 is: " <<sizeof p1 << endl;
 cout <<"\nsizeof p2 is: " <<sizeof p2 << endl;
 cout <<"\nsizeof p3 is: " <<sizeof p3 << endl;
 cout <<"\nsizeof p4 is: " <<sizeof p4 << endl;
 cout <<"\nsizeof p5 is: " <<sizeof p5 << endl;


 int score{10};
 double high_temp{100.7};

 int *score_ptr{nullptr};

 score_ptr = &score;
 cout <<"Value of score is: " << score << endl;
 cout <<"Address of score is: " << &score << endl;
 cout <<"value of score_ptr is: " << score_ptr << endl;

 // score_ptr = &high_temp;  // compiler error
*/


/*
 //Section 12 - Dereferencing a Pointer
 int score{100};
 int *score_ptr{&score};

 cout << *score_ptr << endl;

 *score_ptr = 200;

 cout << *score_ptr << endl;
 cout << score << endl;

 cout <<"\n--------------------------------" <<endl;
 double high_temp{100.7};
 double low_temp{37.4};
 double *temp_ptr{&high_temp};

 cout << *temp_ptr << endl;
 temp_ptr = &low_temp;
 cout << *temp_ptr << endl;

 cout <<"\n---------------------------------" << endl;

 string name{"Frank"};
 string *string_ptr{&name};

 cout << *string_ptr << endl;
 name = "James";
 cout << *string_ptr << endl;

 cout <<"\n------------------------------------" << endl;
 vector<string> stooges{"Larry","Moe","Curly"};
 vector<string> *vector_ptr{nullptr};

 vector_ptr = &stooges;

 cout << "First stooge: " << (*vector_ptr).at(0) << endl;

 cout << "Stooges: ";
 for (auto stooge: *vector_ptr)
	 cout << stooge << " ";
 cout << endl;
*/


/*
 //Section 12 - Dyanamic Memory Allocation
 int *int_ptr{nullptr};
 int_ptr = new int;
 cout << int_ptr << endl;
 delete int_ptr;

 size_t size{0};
 double *temp_ptr{nullptr};

 cout << "How many temps?";
 cin >> size;

 temp_ptr = new double [size];

 cout << temp_ptr << endl;

 delete [] temp_ptr;
*/

/*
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
*/






  cout << endl;
  return 0;
}

/*
 //Section 11 Function prototype
 const double pi {3.14159};

 double calc_area_circle(double radius){
     return pi * radius * radius;
 }


double calc_volume_cylinder(double radius, double height){
     //return pi * radius *radius * height;
     return calc_area_circle(radius)*height;
 }

 void volume_cylinder(){
     double radius{};
     double height{};
     cout <<"\nEnter the radius of the cylinder: ";
     cin >> radius;
     cout <<"\nEnter the height of the cylinder: ";
     cin >> height;

     cout <<"The volume of a cylinder with radius " << radius << " and height " << height << " is " << calc_volume_cylinder(radius,height)<<endl;
 }


  void area_circle(){
     double radius{};
     cout << "\nEnter the radius o fthe circle: ";
     cin >> radius;

     cout << "The area of a circle with radius " << radius << " is " << calc_area_circle(radius) <<endl;

 }
 */

